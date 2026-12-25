// Claude as the admin assistant's brain. Same tools and safety rules as before; only the model call differs.
// The site's zyp runs on Gemini when GEMINI_API_KEY is set. Claude is used if there is no Gemini key, or AI_BRAIN=claude.
// Optional: CLAUDE_MODEL (default claude-sonnet-5-6), CLAUDE_EFFORT (default low, for quick answers).
import type { ModelMessage, ModelResponse } from './adminAiCore.ts';

const key = () => (process.env.ANTHROPIC_API_KEY || '').trim();

export function useClaude(): boolean {
  const brain = (process.env.AI_BRAIN || '').trim().toLowerCase();
  if (!key() || brain === 'gemini') return false;
  return brain === 'claude' || !(process.env.GEMINI_API_KEY || '').trim();
}

/** Which brain zyp will use, for the boot log (never prints a key). */
export function aiBrainName(): string {
  if (useClaude()) return 'claude';
  return (process.env.GEMINI_API_KEY || '').trim() ? 'gemini' : 'none';
}

export async function callClaude(
  messages: ModelMessage[],
  system: string,
  tools: unknown,
  retryDelayMs = 1500
): Promise<ModelResponse> {
  const body = JSON.stringify({
    model: (process.env.CLAUDE_MODEL || 'claude-sonnet-5-6').trim(),
    max_tokens: 8000, // thinking counts toward this
    output_config: { effort: (process.env.CLAUDE_EFFORT || 'low').trim() },
    // Tools and instructions are the same every time, so cache them: cheaper and faster.
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    tools,
    messages,
  });
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key(), 'anthropic-version': '2023-06-01' },
        body,
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, retryDelayMs));
        continue;
      }
      throw new Error('Claude did not answer in time. Please try again.');
    }
    if (res.ok) {
      // Keep every block (including thinking): the API needs them back with the tool results.
      const j = (await res.json()) as ModelResponse;
      if (j.stop_reason === 'refusal') return { content: [{ type: 'text', text: 'I can’t help with that one.' }], stop_reason: 'end_turn' };
      // A cut-off reply may hold a half-written action, so never run it.
      if (j.stop_reason === 'max_tokens') throw new Error('The answer was too long. Please ask for less at once.');
      return { content: j.content, stop_reason: j.stop_reason };
    }
    if (res.status === 401 || res.status === 403) throw new Error('The Claude key was rejected. Check ANTHROPIC_API_KEY in Render.');
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, retryDelayMs));
      continue;
    }
    let detail = '';
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message || '';
    } catch {
      /* no detail */
    }
    throw new Error(`Claude error ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }
}
