/**
 * Multi-account detection that does not lean on IP addresses (VPN users are normal, so a shared IP is only weak
 * evidence). It combines independent kinds of evidence and only calls an account "likely" when two or more
 * different kinds agree:
 *   money     same withdrawal address, cash codes passed between accounts
 *   identity  e-mail dot/plus tricks, names built from the same stem (illmatic1 / illmatic2 / 1llmatic), same
 *             uncommon e-mail domain
 *   device    the same rare browser/device signature (user-agent) on different accounts
 *   network   a shared IP, but ONLY when few accounts use it (crowded IPs are VPN exits / carriers and are ignored)
 *   referral  invited by each other or by the same referrer, referral farms
 *   timing    signed up minutes apart (supporting evidence only, never proof alone)
 *   behavior  bets placed within seconds of each other, the same betting habits
 * Everything here is advice for the admin, not proof.
 */
import { store } from './store.ts';
import type { BetRecord, UserRecord } from './types.ts';
import { agentCrowd, agentGroups, ipCrowd, ipsOfUser, sharedIpGroups, usersByAgents, usersOnIps, sharedDeviceGroups, countriesOf } from './userIpLog.ts';

type Cat = 'money' | 'identity' | 'device' | 'network' | 'referral' | 'timing' | 'behavior';
const CAPS: Record<Cat, number> = { money: 60, identity: 45, device: 60, network: 14, referral: 30, timing: 14, behavior: 28 };
/** Kinds of evidence that are independent of "they look the same" and count toward the two-kinds rule. */
const STRONG_CATS: Cat[] = ['money', 'identity', 'device', 'referral', 'behavior'];

const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'aol.com', 'mail.com', 'gmx.com', 'zoho.com', 'yandex.com', 'mail.ru',
]);
const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', 'sharklasers.com', 'tempmail.com', 'temp-mail.org', '10minutemail.com', 'yopmail.com',
  'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mailnesia.com', 'tempmailo.com',
]);
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

/** "Illmatic_99" -> "illmatic", "1llmatic2" -> "illmatic": the part of a name people reuse across accounts. */
export function nameStem(name: string): string {
  let s = String(name || '').toLowerCase().replace(/[\d\s._\-]+$/, '');
  s = s.replace(/[0134578@$]/g, (c) => LEET[c] || c);
  return s.replace(/[^a-z]/g, '');
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

interface Idx {
  u: UserRecord;
  stem: string;
  eStem: string;
  eCore: string;
  domain: string;
}

function indexOf(u: UserRecord): Idx {
  const [local = '', domainRaw = ''] = String(u.email || '').toLowerCase().split('@');
  const domain = domainRaw === 'googlemail.com' ? 'gmail.com' : domainRaw;
  const base = local.split('+')[0].replace(/\./g, '');
  return { u, stem: nameStem(u.username), eStem: nameStem(base), eCore: `${base}@${domain}`, domain };
}

function buildIndex(): Idx[] {
  return Object.values(store.users).filter((u) => !u.isAdmin).map(indexOf);
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function iso(ms?: number): string | null {
  return ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : null;
}

function referrerOf(u: UserRecord): UserRecord | undefined {
  const ref = u.affiliate?.referredBy;
  if (!ref) return undefined;
  return store.users[ref] || Object.values(store.users).find((x) => x.affiliate?.code === ref);
}

interface Evidence {
  cat: Cat;
  pts: number;
  text: string;
}

const SAME_DEVICE = 'logged in on the same phone/browser (same device ID)';

function verdictOf(ev: Evidence[]): { score: number; verdict: 'very_likely' | 'likely' | 'possible' | 'weak'; kinds: Cat[] } {
  const byCat = new Map<Cat, number>();
  for (const e of ev) byCat.set(e.cat, Math.min(CAPS[e.cat], (byCat.get(e.cat) || 0) + e.pts));
  let score = 0;
  for (const v of byCat.values()) score += v;
  score = Math.min(100, score);
  const kinds = STRONG_CATS.filter((c) => (byCat.get(c) || 0) >= 14);
  const money = byCat.get('money') || 0;
  const sameDevice = ev.some((e) => e.text === SAME_DEVICE);
  let verdict: 'very_likely' | 'likely' | 'possible' | 'weak' = 'weak';
  if (sameDevice || money >= 35 || (score >= 60 && kinds.length >= 2)) verdict = 'very_likely';
  else if (score >= 40 && kinds.length >= 2) verdict = 'likely';
  else if (score >= 28 && kinds.length >= 1) verdict = 'possible';
  return { score, verdict, kinds };
}

function betsOf(userId: string): BetRecord[] {
  return store.bets.filter((b) => b.userId === userId);
}

export async function analyzeMultiAccount(u: UserRecord) {
  const found = new Map<string, { user: UserRecord; ev: Evidence[] }>();
  const add = (o: UserRecord | undefined, ev: Evidence) => {
    if (!o || o.id === u.id || o.isAdmin) return;
    const cur = found.get(o.id) || { user: o, ev: [] };
    if (!cur.ev.some((e) => e.text === ev.text)) cur.ev.push(ev);
    found.set(o.id, cur);
  };

  const all = buildIndex();
  const me = indexOf(u);

  // --- identity: e-mail tricks, names built from one stem, an unusual shared e-mail domain
  const myCustom = me.domain && !FREE_MAIL.has(me.domain) && !DISPOSABLE.has(me.domain);
  for (const o of all) {
    if (o.u.id === u.id) continue;
    if (o.eCore === me.eCore) add(o.u, { cat: 'identity', pts: 40, text: `same e-mail once dots/+tags are removed (${o.u.email})` });
    else if (me.eStem.length >= 4 && o.eStem === me.eStem) add(o.u, { cat: 'identity', pts: 24, text: `e-mail names share the stem "${me.eStem}" (${o.u.email})` });
    if (me.stem.length >= 4 && o.stem === me.stem) add(o.u, { cat: 'identity', pts: 20, text: `username built from the same stem "${me.stem}" (${o.u.username})` });
    else if (me.stem.length >= 5 && o.stem.length >= 5 && lev(me.stem, o.stem) <= 1) add(o.u, { cat: 'identity', pts: 16, text: `username nearly identical after removing digits/leet (${o.u.username})` });
    if (myCustom && o.domain === me.domain) add(o.u, { cat: 'identity', pts: 14, text: `same uncommon e-mail domain @${me.domain}` });
  }

  // --- money: same withdrawal address, cash codes passed between the two accounts
  const myAddrs = new Set(
    store.transactions.filter((t) => t.userId === u.id && t.type === 'withdrawal' && t.address).map((t) => String(t.address).toLowerCase())
  );
  if (myAddrs.size) {
    for (const t of store.transactions) {
      if (t.userId !== u.id && t.type === 'withdrawal' && t.address && myAddrs.has(String(t.address).toLowerCase())) {
        add(store.users[t.userId], { cat: 'money', pts: 45, text: `withdraws to the same wallet address (${String(t.address).slice(0, 8)}…)` });
      }
    }
  }
  for (const c of store.cashCodes || []) {
    if (c.createdByUserId === u.id) {
      for (const cl of c.claims || []) if (cl.userId !== u.id) add(store.users[cl.userId], { cat: 'money', pts: 35, text: `claimed a cash code this account created ($${round2(cl.amountUsdt)})` });
    } else if (c.createdByUserId && (c.claims || []).some((cl) => cl.userId === u.id)) {
      add(store.users[c.createdByUserId], { cat: 'money', pts: 35, text: 'created a cash code this account claimed' });
    }
  }

  // --- referral
  const myRef = referrerOf(u);
  if (myRef) add(myRef, { cat: 'referral', pts: 25, text: 'invited this account (referrer)' });
  const referees = Object.values(store.users).filter((x) => referrerOf(x)?.id === u.id);
  for (const r of referees) add(r, { cat: 'referral', pts: 20, text: 'was invited by this account' });
  if (myRef) {
    for (const sib of Object.values(store.users)) {
      if (sib.id !== u.id && referrerOf(sib)?.id === myRef.id) add(sib, { cat: 'referral', pts: 15, text: `signed up through the same referrer (@${myRef.username})` });
    }
  }

  for (const g of await sharedDeviceGroups(u.id).catch(() => [])) {
    for (const id of g.userIds) add(store.users[id], { cat: 'device', pts: 55, text: SAME_DEVICE });
  }

  // --- device + network (needs the IP log; IPs shared by many accounts are VPN/carrier noise and are ignored)
  const mine = await ipsOfUser(u.id).catch(() => []);
  const myIps = [...new Set(mine.map((r) => r.ip))];
  const myUas = [...new Set(mine.map((r) => r.userAgent).filter((x): x is string => !!x))];
  const ipCounts = await ipCrowd(myIps).catch(() => new Map<string, number>());
  const crowdedIps = myIps.filter((ip) => (ipCounts.get(ip) || 0) >= 5);
  const smallIps = myIps.filter((ip) => {
    const c = ipCounts.get(ip) || 0;
    return c >= 2 && c <= 4;
  });
  const uaCounts = await agentCrowd(myUas).catch(() => new Map<string, number>());
  const rareUas = myUas.filter((ua) => (uaCounts.get(ua) || 0) >= 2 && (uaCounts.get(ua) || 0) <= 5);
  const uaRows = await usersByAgents(rareUas).catch(() => []);
  for (const r of uaRows) {
    const n = uaCounts.get(r.userAgent || '') || 0;
    const sameNet = myIps.includes(r.ip);
    add(store.users[r.userId], {
      cat: 'device',
      pts: sameNet ? 26 : n <= 3 ? 20 : 14,
      text: sameNet
        ? `same device/browser signature on the same network (signature seen on only ${n} accounts)`
        : `same device/browser signature (seen on only ${n} accounts)`,
    });
  }
  const ipRows = await usersOnIps(smallIps).catch(() => []);
  for (const r of ipRows) {
    const c = ipCounts.get(r.ip) || 0;
    add(store.users[r.userId], { cat: 'network', pts: c <= 2 ? 12 : c === 3 ? 9 : 5, text: `shared IP ${r.ip} (only ${c} accounts use it, so it is not a VPN crowd)` });
  }

  // --- timing (supporting only: never discovers a candidate by itself) and behavior
  const myBets = betsOf(u.id);
  for (const [id, hit] of found) {
    const dt = Math.abs((hit.user.createdAt || 0) - (u.createdAt || 0));
    if (dt <= 10 * 60_000) hit.ev.push({ cat: 'timing', pts: 14, text: `signed up ${Math.max(1, Math.round(dt / 60_000))} min apart` });
    else if (dt <= 60 * 60_000) hit.ev.push({ cat: 'timing', pts: 8, text: `signed up ${Math.round(dt / 60_000)} min apart` });
    else if (dt <= 6 * 3_600_000) hit.ev.push({ cat: 'timing', pts: 3, text: 'signed up within a few hours of each other' });
    const theirBets = betsOf(id);
    if (myBets.length && theirBets.length) {
      let close = 0;
      for (const a of myBets.slice(0, 80)) if (theirBets.some((b) => Math.abs(b.createdAt - a.createdAt) <= 3000)) close++;
      if (close >= 2) hit.ev.push({ cat: 'behavior', pts: 20, text: `${close} bets placed within 3 seconds of this account's bets` });
      const top = (bs: BetRecord[]) => {
        const m = new Map<string, number>();
        for (const b of bs) m.set(String(b.game), (m.get(String(b.game)) || 0) + 1);
        return [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
      };
      const avg = (bs: BetRecord[]) => bs.reduce((a, b) => a + (b.betUsd || 0), 0) / Math.max(1, bs.length);
      if (myBets.length >= 5 && theirBets.length >= 5 && top(myBets) === top(theirBets) && Math.abs(avg(myBets) - avg(theirBets)) <= 0.25 * Math.max(avg(myBets), avg(theirBets), 0.01)) {
        hit.ev.push({ cat: 'behavior', pts: 8, text: `same favourite game (${top(myBets)}) and similar bet size` });
      }
    }
  }

  const rows = [...found.values()]
    .map((h) => ({ ...h, ...verdictOf(h.ev) }))
    .filter((h) => h.verdict !== 'weak' || h.score >= 12)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const neighbours = all
    .filter((o) => o.u.id !== u.id && Math.abs((o.u.createdAt || 0) - (u.createdAt || 0)) <= 15 * 60_000)
    .slice(0, 6)
    .map((o) => ({ username: o.u.username, joined: iso(o.u.createdAt) }));

  const countries = await countriesOf([u.id, ...rows.map((h) => h.user.id)]).catch(() => new Map<string, string[]>());
  const noDeposit = referees.filter((r) => !r.hasDeposited && (r.totalDepositedUsd || 0) <= 0).length;
  return {
    user: u.username,
    countries: countries.get(u.id) || [],
    scannedAccounts: all.length,
    candidates: rows.map((h) => ({
      username: h.user.username,
      email: h.user.email,
      countries: countries.get(h.user.id) || [],
      joined: iso(h.user.createdAt),
      suspended: !!h.user.suspended,
      depositedUsd: round2(h.user.totalDepositedUsd || 0),
      verdict: h.verdict,
      score: h.score,
      independentKinds: h.kinds,
      evidence: h.ev.map((e) => `[${e.cat}] ${e.text}`),
    })),
    context: {
      ipsOnRecord: myIps.length,
      crowdedIpsIgnored: crowdedIps.length,
      deviceSignaturesOnRecord: myUas.length,
      signupNeighbours15min: neighbours,
      referral:
        referees.length >= 3
          ? { referees: referees.length, neverDeposited: noDeposit, farmSuspected: noDeposit >= Math.ceil(referees.length * 0.6) }
          : null,
    },
    howToRead:
      'very_likely means the same device ID, a shared payout wallet, or two or more different kinds of evidence. Device IDs and real IPs are only recorded from the date this was switched on. IPs used by 5+ accounts are VPN/carrier noise and are ignored. A device signature is coarse, so it only counts when few accounts share it. Timing only supports other evidence.',
  };
}

// ---------------------------------------------------------------------------
// Platform-wide sweep: groups of accounts that look like one person, without starting from any user
// ---------------------------------------------------------------------------

export async function sweepMultiAccounts(limit = 10) {
  const all = buildIndex();
  const byId = new Map(all.map((o) => [o.u.id, o]));
  const pair = new Map<string, { a: string; b: string; ev: Evidence[] }>();
  const link = (ids: string[], ev: Evidence) => {
    const list = [...new Set(ids)].filter((id) => byId.has(id)).slice(0, 10);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i] < list[j] ? [list[i], list[j]] : [list[j], list[i]];
        const key = `${a}|${b}`;
        const cur = pair.get(key) || { a, b, ev: [] };
        if (!cur.ev.some((e) => e.text === ev.text)) cur.ev.push(ev);
        pair.set(key, cur);
      }
    }
  };
  const group = (keyOf: (o: Idx) => string | null, make: (k: string) => Evidence) => {
    const m = new Map<string, string[]>();
    for (const o of all) {
      const k = keyOf(o);
      if (k) m.set(k, [...(m.get(k) || []), o.u.id]);
    }
    for (const [k, ids] of m) if (ids.length >= 2 && ids.length <= 10) link(ids, make(k));
  };

  group((o) => (o.stem.length >= 4 ? o.stem : null), (k) => ({ cat: 'identity', pts: 20, text: `usernames share the stem "${k}"` }));
  group((o) => (o.eStem.length >= 4 ? o.eStem : null), (k) => ({ cat: 'identity', pts: 24, text: `e-mail names share the stem "${k}"` }));
  group((o) => o.eCore, () => ({ cat: 'identity', pts: 40, text: 'same e-mail once dots/+tags are removed' }));
  group((o) => (o.domain && !FREE_MAIL.has(o.domain) && !DISPOSABLE.has(o.domain) ? o.domain : null), (k) => ({ cat: 'identity', pts: 14, text: `same uncommon e-mail domain @${k}` }));

  const addrUsers = new Map<string, Set<string>>();
  for (const t of store.transactions) {
    if (t.type === 'withdrawal' && t.address) {
      const k = String(t.address).toLowerCase();
      addrUsers.set(k, (addrUsers.get(k) || new Set()).add(t.userId));
    }
  }
  for (const [k, s] of addrUsers) if (s.size >= 2 && s.size <= 10) link([...s], { cat: 'money', pts: 45, text: `same withdrawal wallet (${k.slice(0, 8)}…)` });
  for (const c of store.cashCodes || []) {
    if (c.createdByUserId) for (const cl of c.claims || []) if (cl.userId !== c.createdByUserId) link([c.createdByUserId, cl.userId], { cat: 'money', pts: 35, text: 'passed money through a player-made cash code' });
  }

  // referral farms: one referrer whose invitees mostly never deposit
  const byRef = new Map<string, UserRecord[]>();
  for (const o of all) {
    const r = referrerOf(o.u);
    if (r) byRef.set(r.id, [...(byRef.get(r.id) || []), o.u]);
  }
  for (const [rid, list] of byRef) {
    const dead = list.filter((x) => !x.hasDeposited && (x.totalDepositedUsd || 0) <= 0);
    if (list.length >= 3 && dead.length >= Math.ceil(list.length * 0.6)) link([rid, ...dead.map((x) => x.id)], { cat: 'referral', pts: 25, text: `referral farm pattern (${dead.length} of ${list.length} invitees never deposited)` });
  }

  for (const g of await sharedDeviceGroups().catch(() => [])) link(g.userIds, { cat: 'device', pts: 55, text: SAME_DEVICE });

  // rare device signatures and small shared IPs (crowded IPs are skipped)
  for (const g of await agentGroups(60).catch(() => [])) link(g.userIds, { cat: 'device', pts: 18, text: `same rare device/browser signature (${g.userIds.length} accounts)` });
  for (const g of await sharedIpGroups(60).catch(() => [])) if (g.userIds.length <= 4) link(g.userIds, { cat: 'network', pts: 8, text: `shared IP ${g.ip} (${g.userIds.length} accounts)` });

  // sign-up bursts: 3+ accounts within 15 minutes (supporting evidence only)
  const sorted = [...all].sort((a, b) => (a.u.createdAt || 0) - (b.u.createdAt || 0));
  for (let i = 0; i < sorted.length; i++) {
    const win = [sorted[i]];
    for (let j = i + 1; j < sorted.length && (sorted[j].u.createdAt || 0) - (sorted[i].u.createdAt || 0) <= 15 * 60_000; j++) win.push(sorted[j]);
    if (win.length >= 3) link(win.map((w) => w.u.id), { cat: 'timing', pts: 8, text: 'signed up in the same 15-minute burst' });
  }

  // keep only pairs backed by real evidence, then merge pairs into clusters
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while ((parent.get(r) ?? r) !== r) r = parent.get(r) as string;
    parent.set(x, r);
    return r;
  };
  const kept: { a: string; b: string; ev: Evidence[]; score: number; verdict: string }[] = [];
  for (const p of pair.values()) {
    const v = verdictOf(p.ev);
    if (v.verdict === 'weak') continue;
    kept.push({ ...p, score: v.score, verdict: v.verdict });
    parent.set(find(p.a), find(p.b));
  }
  const clusters = new Map<string, { ids: Set<string>; best: number; verdict: string; why: Set<string> }>();
  for (const p of kept) {
    const root = find(p.a);
    const c = clusters.get(root) || { ids: new Set<string>(), best: 0, verdict: 'possible', why: new Set<string>() };
    c.ids.add(p.a);
    c.ids.add(p.b);
    if (p.score > c.best) {
      c.best = p.score;
      c.verdict = p.verdict;
    }
    for (const e of p.ev) if (e.cat !== 'timing') c.why.add(e.text);
    clusters.set(root, c);
  }
  const out = [...clusters.values()]
    .sort((a, b) => b.best - a.best || b.ids.size - a.ids.size)
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map((c) => ({
      confidence: c.verdict,
      score: c.best,
      size: c.ids.size,
      members: [...c.ids].slice(0, 12).map((id) => {
        const x = byId.get(id)?.u;
        return x
          ? { username: x.username, email: x.email, joined: iso(x.createdAt), depositedUsd: round2(x.totalDepositedUsd || 0), suspended: !!x.suspended }
          : { id };
      }),
      why: [...c.why].slice(0, 6),
    }));
  return {
    scannedAccounts: all.length,
    clusters: out,
    note: 'Groups need the same device ID, a shared payout wallet, or two or more different kinds of evidence. Shared IPs used by 5+ accounts (VPNs, carriers) are ignored. Advice only, not proof.',
  };
}
