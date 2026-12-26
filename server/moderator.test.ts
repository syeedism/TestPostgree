import assert from 'node:assert/strict';
import test from 'node:test';
import { chatTimeoutMessage, registerModeratorRoutes } from './moderator.ts';

test('a moderator handles chat and support, and nobody else can', async () => {
  const users: Record<string, any> = { mod: { id: 'mod', username: 'mo' }, boss: { id: 'boss', username: 'boss', isAdmin: true }, p: { id: 'p', username: 'pat' } };
  const chat: any[] = [{ id: 'm1', userId: 'p', username: 'pat', text: 'spam', createdAt: 1 }, { id: 'm2', userId: 'boss', username: 'boss', text: 'hi', isAdmin: true, createdAt: 2 }];
  const replies: string[] = [];
  const routes: { method: string; path: string; handlers: any[] }[] = [];
  const router = {
    get: (path: string, ...handlers: any[]) => routes.push({ method: 'GET', path, handlers }),
    post: (path: string, ...handlers: any[]) => routes.push({ method: 'POST', path, handlers }),
  };
  const as = (req: any, _res: any, next: () => void) => { req.authUser = users[req.who]; next(); };
  registerModeratorRoutes(router as any, {
    requireAuth: as, requireAdmin: as, findUser: (id) => users[id], chat: () => chat, pinnedId: () => null,
    support: () => [{ id: 's1', userId: 'p', username: 'pat', senderRole: 'user', senderName: 'pat', text: 'help', readByAdmin: false, readByUser: true, createdAt: 3 }],
    deleteMessage: async (id) => { chat.splice(chat.findIndex((m) => m.id === id), 1); }, pinMessage: async () => {},
    reply: async (_m, _t, text) => { replies.push(text); }, markRead: async () => {}, log: async () => {},
  });
  const call = (path: string, who: string, body?: unknown) =>
    new Promise<{ status: number; data: any }>((done) => {
      const method = body === undefined ? 'GET' : 'POST';
      const params: Record<string, string> = {};
      const route = routes.find((r) => {
        const want = r.path.split('/');
        const got = path.split('/');
        return r.method === method && want.length === got.length && want.every((w, i) => (w.startsWith(':') ? ((params[w.slice(1)] = got[i]), true) : w === got[i]));
      })!;
      const res = { code: 200, headersSent: false, status(c: number) { this.code = c; return this; }, json(data: unknown) { done({ status: this.code, data }); return this; } };
      const req = { who, body, params };
      route.handlers[0](req, res, () => route.handlers[1](req, res));
    });
    assert.equal((await call('/mod/inbox', 'p')).status, 403);
    await call('/admin/users/mod/moderator', 'boss', { enabled: true });
    assert.equal((await call('/mod/chat/m2/delete', 'mod', {})).status, 403, 'admin messages are protected');
    assert.equal((await call('/mod/chat/m1/delete', 'mod', {})).status, 200);
    assert.equal((await call('/mod/users/boss/timeout', 'mod', { minutes: 10 })).status, 403);
    assert.equal((await call('/mod/users/p/timeout', 'mod', { minutes: 10 })).status, 200);
    assert.match(chatTimeoutMessage('p')!, /10 more minutes/);
    const inbox = (await call('/mod/inbox', 'mod')).data;
    assert.equal(inbox.threads[0].unread, 1);
    assert.equal((await call('/mod/inbox/p/reply', 'mod', { text: 'On it' })).status, 200);
    assert.deepEqual(replies, ['On it']);
});

test('the support badge opens player details and personal chats, not chat moderation', async () => {
  const users: Record<string, any> = { help: { id: 'help', username: 'h' }, p: { id: 'p', username: 'pat' }, boss: { id: 'boss', username: 'boss', isAdmin: true } };
  const routes: Record<string, any[]> = {};
  const router = { get: (path: string, ...h: any[]) => (routes[`GET ${path}`] = h), post: (path: string, ...h: any[]) => (routes[`POST ${path}`] = h) };
  const as = (req: any, _res: any, next: () => void) => { req.authUser = users[req.who]; next(); };
  const seen: string[] = [];
  registerModeratorRoutes(router as any, {
    requireAuth: as, requireAdmin: as, findUser: (id) => users[id], chat: () => [], pinnedId: () => null, support: () => [],
    deleteMessage: async () => {}, pinMessage: async () => {}, reply: async () => {}, markRead: async () => {},
    log: async (_a, action) => { seen.push(action); },
    isSupport: (id) => id === 'help', playerDetail: (u) => ({ username: u.username }),
  });
  const call = (route: string, who: string, userId = 'p') =>
    new Promise<number>((done) => {
      const [first, last] = routes[route];
      const res = { code: 200, headersSent: false, status(c: number) { this.code = c; return this; }, json() { done(this.code); return this; } };
      const req = { who, body: {}, params: { userId } };
      first(req, res, () => last(req, res));
    });
  assert.equal(await call('GET /mod/players/:userId', 'help'), 200);
  assert.deepEqual(seen, ['SUPPORT VIEWED PLAYER']);
  assert.equal(await call('GET /mod/players/:userId', 'help', 'boss'), 404);
  assert.equal(await call('GET /mod/players/:userId', 'p'), 403);
  assert.equal(await call('GET /mod/inbox', 'help'), 200);
  assert.equal(await call('GET /mod/chat', 'help'), 403);
});
