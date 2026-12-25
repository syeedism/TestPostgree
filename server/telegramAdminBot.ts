/**
 * Telegram admin bot: the whole admin panel as a chat, for the site owner only.
 *
 * - Menu sections with buttons (requests, users, cash codes, rain, races, chat) and typed commands.
 * - Any other message goes to the admin AI assistant (Claude or Gemini), with Confirm / Cancel buttons for risky actions.
 * - Alerts: new deposit / withdrawal requests, KYC and support messages arrive in Telegram with action buttons.
 *
 * Environment (Render):
 *   TELEGRAM_ADMIN_BOT_TOKEN  token of a bot made just for this (@BotFather).
 *   TELEGRAM_ADMIN_IDS        your numeric Telegram id(s), comma separated. Send /myid to the bot to see yours.
 * Only those ids are ever obeyed. Everyone else gets nothing but their own id.
 * The bot calls this server's own admin API on localhost with a private key derived from the token, so it can do exactly
 * what the admin panel does, with the same checks. The token is only read from the environment and is never logged.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import { ADMIN_EMAIL } from './store.ts';
import { cancelAdminAiAction, chatWithAdminAi, confirmAdminAiAction, isAdminAiConfigured } from './adminAi.ts';

const token = () => (process.env.TELEGRAM_ADMIN_BOT_TOKEN || '').trim();
const secret = () => crypto.createHash('sha256').update(`hd-admin-bot:${token()}`).digest('hex').slice(0, 48);
/** Key the bot sends to this server's own API (checked in requireAuth, localhost only). */
export const adminBotInternalKey = () => (token() ? crypto.createHash('sha256').update(`hd-admin-internal:${token()}`).digest('hex') : '');
const baseUrl = () => (process.env.TELEGRAM_WEBHOOK_BASE || 'https://hourdrop.online').replace(/\/+$/, '');
const adminIds = (): Set<string> => new Set<string>((process.env.TELEGRAM_ADMIN_IDS || '').split(/[\s,]+/).filter(Boolean));
const ADMIN_EMAIL_FOR_AI = () => ADMIN_EMAIL;

type Kb = { text: string; data?: string; url?: string }[][];

async function tg(method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; description?: string; result?: any };
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const usd = (n: unknown) => `$${(Math.round(Number(n || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
/** The AI writes plain text with **bold**; turn that into Telegram HTML (escaping everything else first). */
const aiHtml = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,3}\s*(.+)$/gm, '<b>$1</b>');
const keyboard = (kb?: Kb) => (kb ? { inline_keyboard: kb.map((r) => r.map((b) => (b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data || 'noop' }))) } : undefined);

async function send(chatId: number | string, text: string, kb?: Kb) {
  const r = await tg('sendMessage', { chat_id: chatId, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard(kb) });
  if (!r.ok) console.warn('[admin-bot] sendMessage failed:', r.description);
}
async function edit(chatId: number | string, messageId: number, text: string, kb?: Kb) {
  const r = await tg('editMessageText', { chat_id: chatId, message_id: messageId, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard(kb) });
  if (!r.ok && !/not modified/i.test(r.description || '')) await send(chatId, text, kb);
}

/** Calls this server's admin API as the admin (localhost only). */
async function api<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const port = Number(process.env['PORT'] || 3000);
  const res = await fetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-hd-admin-bot': adminBotInternalKey() },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status}).`);
  return json as T;
}

// ---------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------

const MAIN_MENU: Kb = [
  [{ text: '📊 Overview', data: 'm:ov' }, { text: '💳 Requests', data: 'm:req' }],
  [{ text: '👥 Users', data: 'm:usr' }, { text: '🎁 Cash codes', data: 'm:codes' }],
  [{ text: '🌧 Rain', data: 'm:rain' }, { text: '🏁 Wager races', data: 'm:race' }],
  [{ text: '💬 Chat & notices', data: 'm:chat' }, { text: '🤖 Ask the AI', data: 'm:ai' }],
  [{ text: '❓ All commands', data: 'm:help' }],
];
const BACK: Kb = [[{ text: '⬅️ Menu', data: 'm:menu' }]];

const HELP = `<b>HourDrop admin bot</b>

<b>Sections</b> (buttons): /menu
<b>Requests</b> /requests: approve, reject or reject without refund
<b>Users</b> /user &lt;name or email&gt;
/credit &lt;user&gt; &lt;amount&gt; [reason]: add to Main wallet
/debit &lt;user&gt; &lt;amount&gt; [reason]: take from Main wallet
/bonus &lt;user&gt; &lt;amount&gt; [reason]: add to Bonus wallet
/suspend &lt;user&gt; [reason] · /unsuspend &lt;user&gt;
<b>Cash codes</b> /codes · /newcode &lt;amount&gt; [claims] [wager x] [CODE]
<b>Rain</b> /rain: start or pay out balance and wager rain
<b>Races</b> /races · /race &lt;title&gt; | &lt;pool&gt; | &lt;minutes&gt;
<b>Chat</b> /say &lt;text&gt; (as Rainbot) · /notice &lt;title&gt; | &lt;message&gt;
<b>AI</b> just write normally, for example "give @maxx a $5 bonus" or "show today's biggest withdrawals". Risky actions ask you to confirm.
/myid shows your Telegram id.`;

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

async function overviewText() {
  const d = await api<any>('GET', '/admin/overview');
  const s = d.stats || {};
  const lines = Object.entries(s)
    .filter(([, v]) => typeof v === 'number')
    .slice(0, 24)
    .map(([k, v]) => `${esc(k.replace(/([A-Z])/g, ' $1').toLowerCase())}: <b>${typeof v === 'number' && /usd|balance|volume|revenue|profit|deposit|withdraw/i.test(k) ? usd(v) : v}</b>`);
  return `<b>Overview</b>\n\n${lines.join('\n') || 'No stats.'}`;
}

type Wr = { id: string; type: string; status?: string; amount?: number; usdValue?: number; username?: string; symbol?: string; network?: string; address?: string; txHash?: string; createdAt: number; processingAt?: number };

async function showRequests(chatId: number | string, messageId?: number) {
  const d = await api<any>('GET', '/admin/overview');
  const pending = ((d.walletRequests || []) as Wr[]).filter((t) => t.status === 'pending' && (t.type === 'deposit' || t.type === 'withdrawal')).slice(0, 8);
  const head = `<b>Pending requests: ${pending.length}${pending.length === 8 ? '+' : ''}</b>`;
  if (messageId) await edit(chatId, messageId, pending.length ? head : `${head}\n\nNothing waiting. ✅`, BACK);
  else if (!pending.length) await send(chatId, `${head}\n\nNothing waiting. ✅`, BACK);
  else await send(chatId, head, BACK);
  for (const t of pending) await send(chatId, requestCard(t), requestButtons(t.id, t.type, Boolean(t.processingAt)));
}
function requestCard(t: Wr) {
  return `${t.type === 'deposit' ? '⬇️ <b>Deposit</b>' : '⬆️ <b>Withdrawal</b>'}  ${usd(t.usdValue ?? t.amount)}
👤 ${esc(t.username)}  ·  ${ago(t.createdAt)}
${t.amount !== undefined ? `${esc(t.amount)} ${esc(t.symbol || '')} ${esc(t.network || '')}\n` : ''}${t.address ? `<code>${esc(t.address)}</code>\n` : ''}${t.txHash ? `tx <code>${esc(t.txHash)}</code>` : ''}`;
}
const requestButtons = (id: string, type = 'withdrawal', processing = false): Kb => [
  [
    type === 'withdrawal' && !processing
      ? { text: '⏳ Processing', data: `rq:${id}:p` }
      : { text: type === 'withdrawal' ? '✅ Processed' : '✅ Approve', data: `rq:${id}:a` },
    { text: '❌ Reject', data: `rq:${id}:r` },
  ],
  [{ text: '🚫 Reject, no refund', data: `rq:${id}:n` }],
];

type UserRow = { id: string; username: string; email: string };
async function findUsers(q: string): Promise<UserRow[]> {
  const d = await api<any>('GET', '/admin/overview');
  const needle = q.trim().replace(/^@/, '').toLowerCase();
  const all = (d.users || []) as any[];
  const exact = all.filter((u) => String(u.username).toLowerCase() === needle || String(u.email).toLowerCase() === needle || u.id === q.trim());
  const hits = exact.length ? exact : all.filter((u) => String(u.username).toLowerCase().includes(needle) || String(u.email).toLowerCase().includes(needle));
  return hits.slice(0, 8);
}
async function oneUser(q: string): Promise<UserRow> {
  const hits = await findUsers(q);
  if (hits.length === 0) throw new Error(`No user found for "${q}".`);
  if (hits.length > 1 && !hits.some((u) => u.username.toLowerCase() === q.replace(/^@/, '').toLowerCase())) {
    throw new Error(`Several users match "${q}": ${hits.map((u) => u.username).join(', ')}. Be more exact.`);
  }
  return hits.find((u) => u.username.toLowerCase() === q.replace(/^@/, '').toLowerCase()) || hits[0];
}
async function userCard(id: string) {
  const d = await api<any>('GET', `/admin/users/${id}/details`);
  const u = d.user || {};
  const b = u.balances || {};
  const balText = Object.entries(b).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${esc(v)}`).join(' · ') || 'no balance';
  const txs = ((d.transactions || []) as Wr[]).slice(0, 5).map((t) => `• ${esc(t.type)} ${usd(t.usdValue ?? t.amount)} ${esc(t.status || '')} ${ago(t.createdAt)}`).join('\n');
  const text = `<b>${esc(u.username)}</b>  ${u.suspended ? '⛔ suspended' : ''}
${esc(u.email)}
Main: ${balText}
Bonus: ${usd(u.bonusBalanceUsdt)}  ·  Rain: ${usd(u.rainBalanceUsdt)}
KYC: ${esc(u.kycStatus || 'none')}  ·  VIP: ${esc(u.vipTier || u.vipLevel || '-')}
${txs ? `\nLast activity:\n${txs}` : ''}`;
  const kb: Kb = [[u.suspended ? { text: '✅ Unsuspend', data: `us:${id}:u` } : { text: '⛔ Suspend', data: `us:${id}:s` }], [{ text: '⬅️ Users', data: 'm:usr' }]];
  return { text, kb };
}

async function showCodes(chatId: number | string, messageId?: number) {
  const d = await api<any>('GET', '/admin/overview');
  const codes = ((d.cashCodes || []) as any[]).slice(0, 10);
  const text = `<b>Cash codes (${(d.cashCodes || []).length})</b>\n\nCreate: /newcode &lt;amount&gt; [claims] [wager x] [CODE]\nExample: <code>/newcode 5 100 3 WELCOME5</code>`;
  if (messageId) await edit(chatId, messageId, text, BACK);
  else await send(chatId, text, BACK);
  for (const c of codes) {
    const used = (c.claims || []).length;
    await send(chatId, `<code>${esc(c.code)}</code>  ${usd(c.amountUsdt)}\n${used}/${c.maxUses} claimed · ${c.wagerMultiplier ? `${c.wagerMultiplier}x wager (Bonus)` : 'no wager (Main)'} · ${c.enabled ? '🟢 live' : '⏸ paused'}`, [
      [{ text: c.enabled ? '⏸ Pause' : '▶️ Enable', data: `cc:${c.id}:t` }, { text: '📣 Share in chat', data: `cc:${c.id}:s` }, { text: '🗑 Delete', data: `cc:${c.id}:d` }],
    ]);
  }
}

async function showRain(chatId: number | string, messageId?: number) {
  const d = await api<any>('GET', '/admin/overview');
  const b = d.currentRainRound, w = d.currentWagerRainRound;
  const text = `<b>Rain</b>\n\nBalance rain: ${b ? `<b>live</b> (${esc((b.joiners || b.participants || []).length ?? 0)} joined)` : 'none open'}\nWager rain: ${w ? `<b>live</b>` : 'none open'}`;
  const kb: Kb = [
    [{ text: '▶️ Start balance rain', data: 'ra:bs' }, { text: '💧 Pay out balance', data: 'ra:bc' }],
    [{ text: '▶️ Start wager rain', data: 'ra:ws' }, { text: '💧 Pay out wager', data: 'ra:wc' }],
    [{ text: '⬅️ Menu', data: 'm:menu' }],
  ];
  if (messageId) await edit(chatId, messageId, text, kb);
  else await send(chatId, text, kb);
}

async function showRaces(chatId: number | string, messageId?: number) {
  const d = await api<any>('GET', '/admin/overview');
  const races = ((d.wagerRaces || []) as any[]).filter((r) => r.status === 'LIVE').slice(0, 6);
  const text = `<b>Wager races</b>\n\nStart: <code>/race Weekend Race | 500 | 120</code> (title | prize pool | minutes)\n\nLive now: ${races.length}`;
  if (messageId) await edit(chatId, messageId, text, BACK);
  else await send(chatId, text, BACK);
  for (const r of races) await send(chatId, `🏁 <b>${esc(r.title)}</b>  pool ${usd(r.prizePoolUsdt)}`, [[{ text: '✅ Settle now', data: `wr:${r.id}:s` }, { text: '✖️ Cancel', data: `wr:${r.id}:c` }]]);
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

const aiHistory = new Map<string, { role: 'user' | 'assistant'; content: string }[]>();

async function askAi(chatId: number | string, text: string) {
  if (!isAdminAiConfigured()) {
    await send(chatId, 'The AI is not set up. In Render add <code>ANTHROPIC_API_KEY</code> and deploy.', BACK);
    return;
  }
  const email = ADMIN_EMAIL_FOR_AI();
  const key = String(chatId);
  const hist = [...(aiHistory.get(key) || []), { role: 'user' as const, content: text }].slice(-12);
  await tg('sendChatAction', { chat_id: chatId, action: 'typing' });
  try {
    const out = await chatWithAdminAi(email, hist);
    aiHistory.set(key, [...hist, { role: 'assistant' as const, content: out.reply }].slice(-12));
    await send(chatId, aiHtml(out.reply) || 'Done.', out.actions.length ? undefined : BACK);
    for (const a of out.actions) {
      await send(chatId, `⚠️ <b>${esc(a.title)}</b>\n${a.lines.map((l) => esc(l)).join('\n')}`, [[{ text: '✅ Confirm', data: `ai:y:${a.id}` }, { text: '✖️ Cancel', data: `ai:n:${a.id}` }]]);
    }
  } catch (e) {
    await send(chatId, `AI error: ${esc(e instanceof Error ? e.message : 'failed')}`);
  }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function command(chatId: number | string, cmd: string, args: string) {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  switch (cmd) {
    case '/start':
    case '/menu':
      return send(chatId, '<b>HourDrop admin</b>\nChoose a section, or just write to the AI.', MAIN_MENU);
    case '/help':
      return send(chatId, HELP, BACK);
    case '/overview':
      return send(chatId, await overviewText(), BACK);
    case '/requests':
      return showRequests(chatId);
    case '/user': {
      if (!args.trim()) return send(chatId, 'Usage: /user &lt;name or email&gt;');
      const hits = await findUsers(args);
      if (!hits.length) return send(chatId, 'No user found.');
      if (hits.length === 1) { const c = await userCard(hits[0].id); return send(chatId, c.text, c.kb); }
      return send(chatId, `<b>${hits.length} users</b>`, [...hits.map((u) => [{ text: `${u.username}  ·  ${u.email}`, data: `u:${u.id}` }]), ...BACK]);
    }
    case '/credit':
    case '/debit':
    case '/bonus': {
      const amount = Number(parts[1]);
      if (!parts[0] || !(amount > 0)) return send(chatId, `Usage: ${cmd} &lt;user&gt; &lt;amount&gt; [reason]`);
      const u = await oneUser(parts[0]);
      const reason = parts.slice(2).join(' ') || `Telegram admin bot ${cmd.slice(1)}`;
      await api('POST', `/admin/users/${u.id}/balance`, { walletType: cmd === '/bonus' ? 'bonus' : 'main', mode: cmd === '/debit' ? 'debit' : 'credit', amount, reason });
      return send(chatId, `✅ ${cmd === '/debit' ? 'Took' : 'Added'} ${usd(amount)} ${cmd === '/debit' ? 'from' : 'to'} <b>${esc(u.username)}</b> (${cmd === '/bonus' ? 'Bonus' : 'Main'} wallet).`);
    }
    case '/suspend':
    case '/unsuspend': {
      if (!parts[0]) return send(chatId, `Usage: ${cmd} &lt;user&gt;`);
      const u = await oneUser(parts[0]);
      await api('POST', `/admin/users/${u.id}/suspend`, { suspended: cmd === '/suspend', reason: parts.slice(1).join(' ') || (cmd === '/suspend' ? 'Suspended by admin' : '') });
      return send(chatId, `✅ ${esc(u.username)} ${cmd === '/suspend' ? 'suspended' : 'unsuspended'}.`);
    }
    case '/codes':
      return showCodes(chatId);
    case '/newcode': {
      const amount = Number(parts[0]);
      if (!(amount > 0)) return send(chatId, 'Usage: /newcode &lt;amount&gt; [claims] [wager x] [CODE]');
      const r = await api<any>('POST', '/admin/cash-codes', { code: parts[3] || undefined, amountUsdt: amount, maxUses: Math.max(1, Math.round(Number(parts[1]) || 1)), wagerMultiplier: Math.max(0, Number(parts[2]) || 0) });
      const code = r.cashCode?.code || r.code?.code || parts[3] || '(created)';
      return send(chatId, `✅ Cash code <code>${esc(code)}</code> created: ${usd(amount)} × ${Math.max(1, Math.round(Number(parts[1]) || 1))} claims.`);
    }
    case '/rain':
      return showRain(chatId);
    case '/races':
      return showRaces(chatId);
    case '/race': {
      const [title, pool, mins] = args.split('|').map((s) => s.trim());
      if (!title || !(Number(pool) > 0)) return send(chatId, 'Usage: /race Title | prize pool | minutes');
      await api('POST', '/admin/wager-race/start', { title, prizePoolUsdt: Number(pool), prizeSplits: [50, 30, 20], durationMinutes: Math.max(1, Math.round(Number(mins) || 60)), minOdd: 1.2, walletType: 'main', wagerMultiplier: 0 });
      return send(chatId, `✅ Race <b>${esc(title)}</b> started: ${usd(pool)} for ${Math.max(1, Math.round(Number(mins) || 60))} minutes.`);
    }
    case '/say':
      if (!args.trim()) return send(chatId, 'Usage: /say &lt;text&gt;');
      await api('POST', '/admin/chat/rainbot-say', { text: args.trim() });
      return send(chatId, '✅ Sent as Rainbot.');
    case '/notice': {
      const [title, body] = args.split('|').map((s) => s.trim());
      if (!title || !body) return send(chatId, 'Usage: /notice Title | Message');
      await api('POST', '/admin/chat/notice', { title, body, category: 'info', pinToTop: false });
      return send(chatId, '✅ Notice posted.');
    }
    case '/ai':
      return args.trim() ? askAi(chatId, args.trim()) : send(chatId, 'Just write your request, for example: <i>give @maxx a $5 bonus</i>.');
    default:
      return send(chatId, 'Unknown command. See /help.');
  }
}

async function callback(chatId: number | string, messageId: number, data: string) {
  const [kind, a, b, c] = data.split(':');
  if (kind === 'm') {
    if (a === 'menu') return edit(chatId, messageId, '<b>HourDrop admin</b>\nChoose a section, or just write to the AI.', MAIN_MENU);
    if (a === 'ov') return edit(chatId, messageId, await overviewText(), BACK);
    if (a === 'req') return showRequests(chatId, messageId);
    if (a === 'usr') return edit(chatId, messageId, '<b>Users</b>\n\nSend <code>/user name</code> to look one up, then use the buttons.\n\n/credit · /debit · /bonus · /suspend · /unsuspend', BACK);
    if (a === 'codes') return showCodes(chatId, messageId);
    if (a === 'rain') return showRain(chatId, messageId);
    if (a === 'race') return showRaces(chatId, messageId);
    if (a === 'chat') return edit(chatId, messageId, '<b>Chat & notices</b>\n\n/say &lt;text&gt;: post as Rainbot\n/notice Title | Message: post a site notice', BACK);
    if (a === 'ai') return edit(chatId, messageId, '<b>AI assistant</b>\n\nJust write what you want in this chat. It can look up users, give bonuses, start rain and more, and asks you to confirm anything risky.', BACK);
    if (a === 'help') return edit(chatId, messageId, HELP, BACK);
  }
  if (kind === 'rq') {
    const decision = c ?? b;
    const map: Record<string, string> = { p: 'processing', a: 'approve', r: 'reject', n: 'reject_no_refund' };
    await api('POST', `/admin/transactions/${a}/decision`, { decision: map[decision] });
    if (map[decision] === 'processing') {
      return edit(chatId, messageId, '⏳ <b>Processing.</b> The player can no longer cancel. Send the money, then tap Processed.', requestButtons(a, 'withdrawal', true));
    }
    return edit(chatId, messageId, `${map[decision] === 'approve' ? '✅ Approved' : map[decision] === 'reject' ? '❌ Rejected (refunded)' : '🚫 Rejected, no refund'}`);
  }
  if (kind === 'u') { const card = await userCard(a); return edit(chatId, messageId, card.text, card.kb); }
  if (kind === 'us') {
    await api('POST', `/admin/users/${a}/suspend`, { suspended: b === 's', reason: b === 's' ? 'Suspended by admin' : '' });
    const card = await userCard(a);
    return edit(chatId, messageId, card.text, card.kb);
  }
  if (kind === 'cc') {
    if (b === 't') {
      const d = await api<any>('GET', '/admin/overview');
      const cur = ((d.cashCodes || []) as any[]).find((x) => x.id === a);
      await api('PATCH', `/admin/cash-codes/${a}`, { enabled: !cur?.enabled });
      return edit(chatId, messageId, `${cur?.enabled ? '⏸ Paused' : '▶️ Enabled'}: <code>${esc(cur?.code)}</code>`);
    }
    if (b === 's') { await api('POST', `/admin/cash-codes/${a}/share`, {}); return edit(chatId, messageId, '📣 Shared in the public chat.'); }
    if (b === 'd') { await api('DELETE', `/admin/cash-codes/${a}`); return edit(chatId, messageId, '🗑 Deleted.'); }
  }
  if (kind === 'ra') {
    if (a === 'bs') await api('POST', '/admin/rain/trigger', {});
    else if (a === 'ws') await api('POST', '/admin/rain/trigger', { rainType: 'wager' });
    else if (a === 'bc') await api('POST', '/admin/rain/close', { rainType: 'balance' });
    else if (a === 'wc') await api('POST', '/admin/rain/close', { rainType: 'wager' });
    return showRain(chatId, messageId);
  }
  if (kind === 'wr') {
    if (b === 's') await api('POST', `/admin/wager-race/${a}/settle`, {});
    else await api('DELETE', `/admin/wager-race/${a}`);
    return edit(chatId, messageId, b === 's' ? '✅ Race settled.' : '✖️ Race cancelled.');
  }
  if (kind === 'ai') {
    if (a === 'y') {
      const msg = await confirmAdminAiAction(ADMIN_EMAIL_FOR_AI(), b);
      return edit(chatId, messageId, `✅ ${esc(msg)}`);
    }
    cancelAdminAiAction(ADMIN_EMAIL_FOR_AI(), b);
    return edit(chatId, messageId, '✖️ Cancelled.');
  }
}

// ---------------------------------------------------------------------------
// Webhook, registration, alerts
// ---------------------------------------------------------------------------

export async function registerTelegramAdminWebhook(): Promise<void> {
  if (!token()) return;
  try {
    const r = await tg('setWebhook', { url: `${baseUrl()}/api/telegram-admin/webhook`, secret_token: secret(), allowed_updates: ['message', 'callback_query'], max_connections: 5 });
    if (r.ok) {
      await tg('setMyCommands', { commands: [
        { command: 'menu', description: 'Open the admin menu' },
        { command: 'requests', description: 'Pending deposits and withdrawals' },
        { command: 'user', description: 'Look up a user' },
        { command: 'codes', description: 'Cash codes' },
        { command: 'rain', description: 'Rain controls' },
        { command: 'races', description: 'Wager races' },
        { command: 'help', description: 'All commands' },
        { command: 'myid', description: 'Show my Telegram id' },
      ] });
    }
    console.log(`[admin-bot] webhook ${r.ok ? 'registered' : 'NOT registered: ' + (r.description || 'unknown error')}`);
  } catch (e) {
    console.error('[admin-bot] could not register the webhook:', (e as Error)?.message);
  }
}

/** New deposit / withdrawal / KYC / support events, sent to every admin id. Never throws. */
export function telegramAdminAlert(category: 'approvals' | 'kyc' | 'messages', title: string, body: string): void {
  if (!token() || adminIds().size === 0) return;
  const icon = category === 'approvals' ? '💳' : category === 'kyc' ? '🪪' : '💬';
  const kb: Kb = [[{ text: category === 'approvals' ? '💳 Review requests' : '📋 Open menu', data: category === 'approvals' ? 'm:req' : 'm:menu' }]];
  for (const id of adminIds()) void send(id, `${icon} <b>${esc(title)}</b>\n${esc(body)}`, kb).catch(() => undefined);
}

export function registerTelegramAdminRoutes(router: Router) {
  router.post('/telegram-admin/webhook', async (req: Request, res: Response) => {
    const given = String(req.header('x-telegram-bot-api-secret-token') || '');
    const want = token() ? secret() : '';
    if (!want || given.length !== want.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true });
    const u = req.body as any;
    try {
      const msg = u?.message;
      const cb = u?.callback_query;
      const from = (msg?.from || cb?.from)?.id;
      const chatId = msg?.chat?.id ?? cb?.message?.chat?.id;
      if (!from || !chatId) return;
      const text = String(msg?.text || '');
      if (text.startsWith('/myid') || text.startsWith('/start') && !adminIds().has(String(from))) {
        await send(chatId, `Your Telegram id is <code>${from}</code>.${adminIds().has(String(from)) ? '' : '\nTo use this bot, add this number to <code>TELEGRAM_ADMIN_IDS</code> in Render.'}`);
        return;
      }
      if (!adminIds().has(String(from))) return; // strangers get nothing
      if (cb) {
        void tg('answerCallbackQuery', { callback_query_id: cb.id });
        try { await callback(chatId, cb.message.message_id, String(cb.data || '')); } catch (e) { await send(chatId, `⚠️ ${esc(e instanceof Error ? e.message : 'Failed')}`); }
        return;
      }
      if (!text) return;
      try {
        if (text.startsWith('/')) {
          const [head, ...rest] = text.split(/\s+/);
          await command(chatId, head.split('@')[0].toLowerCase(), rest.join(' '));
        } else {
          await askAi(chatId, text);
        }
      } catch (e) {
        await send(chatId, `⚠️ ${esc(e instanceof Error ? e.message : 'Failed')}`);
      }
    } catch (e) {
      console.error('[admin-bot] update failed:', (e as Error)?.message);
    }
  });
}
