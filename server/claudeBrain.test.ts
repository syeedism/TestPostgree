import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callClaude, useClaude } from './claudeBrain.ts';
import { ADMIN_AI_SYSTEM_PROMPT, ADMIN_AI_TOOLS, runAdminAiTurn } from './adminAiCore.ts';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test('is on only with a key, and can be switched back to Gemini', () => {
  delete process.env.AI_BRAIN;
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(useClaude(), false);
  process.env.ANTHROPIC_API_KEY = 'test-key';
  assert.equal(useClaude(), true);
  process.env.AI_BRAIN = 'gemini';
  assert.equal(useClaude(), false);
  delete process.env.AI_BRAIN;
});

test('runs a tool and sends every block back with the result', async (t) => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const sent: any[] = [];
  const answers = [
    reply(529, {}),
    reply(200, { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'platform_summary', input: {} }] }),
    reply(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: '3 pending' }] }),
  ];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: any) => {
    sent.push(JSON.parse(init.body));
    return answers.shift()!;
  });
  const out = await runAdminAiTurn({
    history: [{ role: 'user', content: 'pending?' }],
    callModel: (m) => callClaude(m, ADMIN_AI_SYSTEM_PROMPT, ADMIN_AI_TOOLS, 0),
    runTool: async () => ({ pendingWithdrawals: 3 }),
  });
  assert.equal(out.reply, '3 pending');
  assert.equal(sent.length, 3);
  assert.equal(sent[2].messages[1].content[0].type, 'thinking');
  assert.equal(sent[2].messages[2].content[0].tool_use_id, 't1');
  for (const tool of sent[0].tools) assert.equal(tool.input_schema.type, 'object', tool.name);
});

test('a cut-off answer never runs an action, and a bad key says so', async (t) => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  const answers = [reply(200, { stop_reason: 'max_tokens', content: [] }), reply(401, {})];
  t.mock.method(globalThis, 'fetch', async () => answers.shift()!);
  await assert.rejects(callClaude([], 's', [], 0), /too long/);
  await assert.rejects(callClaude([], 's', [], 0), /key was rejected/);
});
