/**
 * Telegram inbox for the admin. A Telegram Premium account can connect a bot under Settings > Business > Chatbots;
 * Telegram then sends that bot the account's private-chat messages (business_message updates) and lets it reply
 * as the account. This module receives them through a webhook, keeps them in a small table, and exposes them to the
 * admin app next to the website chats. Plain messages sent straight to the bot are stored too.
 *
 * Needs the TELEGRAM_BOT_TOKEN environment variable. The webhook secret is derived from it, so nothing else is needed.
 * The token is only ever read from the environment and is never logged.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

const TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS "telegram_messages" (
    "id" text PRIMARY KEY NOT NULL,
    "chat_id" text NOT NULL,
    "connection_id" text,
    "direction" text NOT NULL,
    "chat_name" text NOT NULL DEFAULT '',
    "username" text NOT NULL DEFAULT '',
    "text" text NOT NULL DEFAULT '',
    "created_at" bigint NOT NULL,
    "is_read" boolean NOT NULL DEFAULT false
  )`,
  `CREATE INDEX IF NOT EXISTS "telegram_messages_chat_idx" ON "telegram_messages" ("chat_id", "created_at" DESC)`,
];

const token = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const secret = () => crypto.createHash('sha256').update(`hd-telegram:${token()}`).digest('hex').slice(0, 48);
const baseUrl = () => (process.env.TELEGRAM_WEBHOOK_BASE || 'https://hourdrop.online').replace(/\/+$/, '');
const ALLOWED = ['message', 'business_connection', 'business_message', 'edited_business_message'];

let ensured = false;
async function pool() {
  if (!isPostgresConfigured()) return null;
  const p = createPool();
  if (!p) return null;
  if (!ensured) {
    for (const q of TABLE_SQL) await p.query(q);
    ensured = true;
  }
  return p;
}

async function tg<T = any>(method: string, body: Record<string, unknown>): Promise<{ ok: boolean; result?: T; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({ ok: false, description: `Telegram answered ${res.status}` }))) as any;
}

/** Points Telegram at this server. Safe to call on every start. */
export async function registerTelegramWebhook(): Promise<{ ok: boolean; message: string }> {
  if (!token()) return { ok: false, message: 'TELEGRAM_BOT_TOKEN is not set.' };
  try {
    const r = await tg('setWebhook', {
      url: `${baseUrl()}/api/telegram/webhook`,
      secret_token: secret(),
      allowed_updates: ALLOWED,
      max_connections: 10,
    });
    console.log(`[telegram] webhook ${r.ok ? 'registered' : 'NOT registered: ' + (r.description || 'unknown error')}`);
    return { ok: !!r.ok, message: r.ok ? 'Webhook registered.' : r.description || 'Telegram refused the webhook.' };
  } catch (e) {
    console.error('[telegram] could not register the webhook:', (e as Error)?.message);
    return { ok: false, message: 'Could not reach Telegram.' };
  }
}

function describe(m: any): string {
  if (typeof m.text === 'string' && m.text) return m.text.slice(0, 4000);
  const cap = typeof m.caption === 'string' && m.caption ? ` ${m.caption.slice(0, 1000)}` : '';
  if (m.photo) return `[photo]${cap}`;
  if (m.voice) return '[voice message]';
  if (m.video_note) return '[video message]';
  if (m.video) return `[video]${cap}`;
  if (m.sticker) return `[sticker ${m.sticker.emoji || ''}]`.replace(' ]', ']');
  if (m.document) return `[file: ${m.document.file_name || 'document'}]${cap}`;
  if (m.audio) return '[audio]';
  if (m.location) return '[location]';
  if (m.contact) return '[contact]';
  return '[unsupported message]';
}

async function saveIncoming(m: any, connectionId: string | null) {
  const chat = m?.chat;
  if (!chat || chat.type !== 'private') return;
  const p = await pool();
  if (!p) return;
  const chatId = String(chat.id);
  const fromCustomer = m.from && String(m.from.id) === chatId;
  const name = [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || chatId;
  await p.query(
    `INSERT INTO telegram_messages (id, chat_id, connection_id, direction, chat_name, username, text, created_at, is_read)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
    [
      `tg_${chatId}_${m.message_id}`,
      chatId,
      connectionId,
      fromCustomer ? 'in' : 'out',
      name,
      chat.username || '',
      describe(m),
      (Number(m.date) || Math.floor(Date.now() / 1000)) * 1000,
      !fromCustomer,
    ]
  );
}

type Auth = (req: any, res: Response, next: any) => void;

export function registerTelegramRoutes(router: Router, requireAdmin: Auth) {
  // Telegram -> us. Public, but only accepted with the secret header Telegram echoes back.
  router.post('/telegram/webhook', async (req: Request, res: Response) => {
    const given = String(req.header('x-telegram-bot-api-secret-token') || '');
    const want = token() ? secret() : '';
    if (!want || given.length !== want.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
      res.status(403).json({ ok: false });
      return;
    }
    try {
      const u = req.body || {};
      if (u.business_message) await saveIncoming(u.business_message, String(u.business_message.business_connection_id || '') || null);
      else if (u.edited_business_message) await saveIncoming(u.edited_business_message, String(u.edited_business_message.business_connection_id || '') || null);
      else if (u.message) await saveIncoming(u.message, null);
    } catch (e) {
      console.error('[telegram] webhook failed:', (e as Error)?.message);
    }
    res.json({ ok: true });
  });

  router.get('/admin/telegram/status', requireAdmin, async (_req: Request, res: Response) => {
    if (!token()) {
      res.json({ configured: false });
      return;
    }
    try {
      const info = await tg<any>('getWebhookInfo', {});
      const me = await tg<any>('getMe', {});
      res.json({
        configured: true,
        bot: me.result?.username || null,
        webhookSet: Boolean(info.result?.url),
        pending: info.result?.pending_update_count ?? 0,
        lastError: info.result?.last_error_message || null,
      });
    } catch {
      res.json({ configured: true, bot: null, webhookSet: false, pending: 0, lastError: 'Could not reach Telegram.' });
    }
  });

  router.post('/admin/telegram/setup', requireAdmin, async (_req: Request, res: Response) => {
    res.json(await registerTelegramWebhook());
  });

  router.get('/admin/telegram/chats', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const p = await pool();
      if (!p) {
        res.json({ chats: [] });
        return;
      }
      const rows = (
        await p.query(
          `SELECT chat_id,
                  max(created_at) AS last_at,
                  sum(CASE WHEN direction = 'in' AND NOT is_read THEN 1 ELSE 0 END)::int AS unread,
                  (array_agg(chat_name ORDER BY created_at DESC))[1] AS name,
                  (array_agg(username ORDER BY created_at DESC))[1] AS username,
                  (array_agg(text ORDER BY created_at DESC))[1] AS last_text,
                  (array_agg(direction ORDER BY created_at DESC))[1] AS last_dir,
                  bool_or(connection_id IS NOT NULL) AS business
           FROM telegram_messages GROUP BY chat_id ORDER BY max(created_at) DESC LIMIT 200`
        )
      ).rows;
      res.json({
        chats: rows.map((r) => ({
          chatId: r.chat_id,
          name: r.name,
          username: r.username,
          unreadCount: r.unread,
          lastAt: Number(r.last_at),
          lastText: r.last_text,
          lastFromMe: r.last_dir === 'out',
          business: r.business,
        })),
      });
    } catch (e) {
      console.error('[telegram] chats failed:', (e as Error)?.message);
      res.json({ chats: [] });
    }
  });

  router.get('/admin/telegram/chats/:chatId/messages', requireAdmin, async (req: Request, res: Response) => {
    try {
      const p = await pool();
      const rows = p
        ? (await p.query('SELECT id, direction, text, created_at, chat_name, username FROM telegram_messages WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 150', [req.params.chatId])).rows
        : [];
      rows.reverse();
      res.json({
        name: rows[rows.length - 1]?.chat_name || '',
        username: rows[rows.length - 1]?.username || '',
        messages: rows.map((r) => ({ id: r.id, fromMe: r.direction === 'out', text: r.text, createdAt: Number(r.created_at) })),
      });
    } catch (e) {
      console.error('[telegram] messages failed:', (e as Error)?.message);
      res.json({ name: '', username: '', messages: [] });
    }
  });

  router.post('/admin/telegram/chats/:chatId/read', requireAdmin, async (req: Request, res: Response) => {
    try {
      const p = await pool();
      if (p) await p.query("UPDATE telegram_messages SET is_read = true WHERE chat_id = $1 AND direction = 'in' AND NOT is_read", [req.params.chatId]);
    } catch (e) {
      console.error('[telegram] mark read failed:', (e as Error)?.message);
    }
    res.json({ ok: true });
  });

  router.post('/admin/telegram/chats/:chatId/reply', requireAdmin, async (req: Request, res: Response) => {
    const text = String(req.body?.text || '').trim().slice(0, 4000);
    if (!text) {
      res.status(400).json({ error: 'Write a message first.' });
      return;
    }
    if (!token()) {
      res.status(503).json({ error: 'Telegram is not connected on the server yet.' });
      return;
    }
    try {
      const p = await pool();
      if (!p) {
        res.status(503).json({ error: 'The database is not available.' });
        return;
      }
      const chatId = req.params.chatId;
      const conn = (
        await p.query('SELECT connection_id FROM telegram_messages WHERE chat_id = $1 AND connection_id IS NOT NULL ORDER BY created_at DESC LIMIT 1', [chatId])
      ).rows[0]?.connection_id as string | undefined;
      const r = await tg<any>('sendMessage', { chat_id: Number(chatId), text, ...(conn ? { business_connection_id: conn } : {}) });
      if (!r.ok) {
        res.status(502).json({ error: r.description || 'Telegram did not accept the message.' });
        return;
      }
      const meta = (await p.query('SELECT chat_name, username FROM telegram_messages WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1', [chatId])).rows[0] || {};
      await p.query(
        `INSERT INTO telegram_messages (id, chat_id, connection_id, direction, chat_name, username, text, created_at, is_read)
         VALUES ($1,$2,$3,'out',$4,$5,$6,$7,true) ON CONFLICT (id) DO NOTHING`,
        [`tg_${chatId}_${r.result?.message_id ?? Date.now()}`, chatId, conn ?? null, meta.chat_name || '', meta.username || '', text, Date.now()]
      );
      res.json({ ok: true });
    } catch (e) {
      console.error('[telegram] reply failed:', (e as Error)?.message);
      res.status(500).json({ error: 'Could not send the message.' });
    }
  });
}
