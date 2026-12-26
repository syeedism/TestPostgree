/**
 * Loans for players with the DEGEN badge.
 *
 * Rules (simple defaults the owner can change):
 * - Only DEGEN badge holders can ask. $10 to $500 per loan, no interest, one open loan at a time.
 * - The admin approves or rejects each request. On approval the full amount goes to the Main Wallet.
 * - While a loan is unpaid the player can withdraw or tip only what is above the amount owed.
 * - Repayment is taken automatically from every deposit that is credited, and the player can also repay
 *   from the Main Wallet in the Loan tab. The admin can close a loan and forgive what is left.
 * Every approval, payout, rejection, repayment and forgiveness goes to the admin log.
 */
import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import type { UserRecord } from './types.ts';
import { isDbLoaded, recordTransaction, roundCrypto, saveNow, setLoanOwedLookup, store } from './store.ts';
import { notifyUserTransactionEvent, notifyUserWalletUpdated } from './rainEngine.ts';
import { upsertTransactionDb, upsertUserDb } from '../src/db/repository.ts';
import { createPool, isPostgresConfigured } from '../src/db/index.ts';

export const LOAN_LIMITS = { minUsd: 10, maxUsd: 500, reasonChars: 200, noteChars: 200 } as const;

export type LoanStatus = 'pending' | 'active' | 'repaid' | 'rejected' | 'cancelled' | 'forgiven';

export interface Loan {
  id: string;
  userId: string;
  amountUsd: number;
  /** What is still owed. Equals amountUsd when paid out, 0 when repaid. */
  owedUsd: number;
  reason: string;
  status: LoanStatus;
  requestedAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  adminNote: string;
  closedAt: number | null;
}

const SQL = `CREATE TABLE IF NOT EXISTS "player_loans" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "amount" numeric NOT NULL,
  "owed" numeric NOT NULL DEFAULT 0,
  "reason" text NOT NULL DEFAULT '',
  "status" text NOT NULL,
  "requested_at" timestamp NOT NULL DEFAULT now(),
  "decided_at" timestamp,
  "decided_by" text,
  "admin_note" text NOT NULL DEFAULT '',
  "closed_at" timestamp
)`;
const INDEX_SQL = `CREATE INDEX IF NOT EXISTS "player_loans_user_idx" ON "player_loans" ("user_id")`;

let loans: Loan[] = [];
let loading: Promise<void> | null = null;
let poolFn: () => ReturnType<typeof createPool> | null = () => (isPostgresConfigured() ? createPool() : null);

/** Tests run without a database. */
export function useLoansMemoryOnly(): void {
  poolFn = () => null;
  loans = [];
  loading = Promise.resolve();
}

const fromRow = (r: any): Loan => ({
  id: r.id,
  userId: r.user_id,
  amountUsd: Number(r.amount),
  owedUsd: Number(r.owed),
  reason: r.reason ?? '',
  status: r.status as LoanStatus,
  requestedAt: new Date(r.requested_at).getTime(),
  decidedAt: r.decided_at ? new Date(r.decided_at).getTime() : null,
  decidedBy: r.decided_by ?? null,
  adminNote: r.admin_note ?? '',
  closedAt: r.closed_at ? new Date(r.closed_at).getTime() : null,
});

export function loadLoans(): Promise<void> {
  loading ??= (async () => {
    const p = poolFn();
    if (!p) return;
    await p.query(SQL);
    await p.query(INDEX_SQL);
    loans = (await p.query('SELECT * FROM player_loans ORDER BY requested_at DESC LIMIT 5000')).rows.map(fromRow);
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function persist(l: Loan): Promise<void> {
  const p = poolFn();
  if (!p) return;
  await p.query(
    `INSERT INTO player_loans (id, user_id, amount, owed, reason, status, requested_at, decided_at, decided_by, admin_note, closed_at)
     VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8,$9,$10,$11)
     ON CONFLICT (id) DO UPDATE SET owed = EXCLUDED.owed, status = EXCLUDED.status, decided_at = EXCLUDED.decided_at,
       decided_by = EXCLUDED.decided_by, admin_note = EXCLUDED.admin_note, closed_at = EXCLUDED.closed_at`,
    [
      l.id,
      l.userId,
      l.amountUsd,
      l.owedUsd,
      l.reason,
      l.status,
      l.requestedAt,
      l.decidedAt ? new Date(l.decidedAt) : null,
      l.decidedBy,
      l.adminNote,
      l.closedAt ? new Date(l.closedAt) : null,
    ]
  );
}
const persistSoon = (l: Loan) => void persist(l).catch((e) => console.error('[loans] save failed:', e));

const isOpen = (l: Loan) => l.status === 'pending' || l.status === 'active';
export const openLoanOf = (userId: string): Loan | null => loans.find((l) => l.userId === userId && isOpen(l)) ?? null;
export const owedBy = (userId: string): number => loans.filter((l) => l.userId === userId && l.status === 'active').reduce((s, l) => s + l.owedUsd, 0);
setLoanOwedLookup((id) => owedBy(id));
export const loansOf = (userId: string): Loan[] => loans.filter((l) => l.userId === userId).slice(0, 20);
export const allLoans = (): Loan[] => loans;

/** Main Wallet money a player may withdraw or tip: everything above what the loan still owes. */
export function withdrawableUsd(user: UserRecord): number {
  return Math.max(0, cents((user.balances.USDT || 0) - owedBy(user.id)));
}

/** Null when the amount leaves enough in the Main Wallet to cover the loan; otherwise why it is refused. */
export function loanBlockReason(user: UserRecord, amountUsd: number): string | null {
  const owed = owedBy(user.id);
  if (owed <= 0) return null;
  const free = withdrawableUsd(user);
  if (amountUsd <= free + 1e-9) return null;
  return `You owe $${owed.toFixed(2)} on your loan, so you can withdraw or tip up to $${free.toFixed(2)} right now. Repay the loan in the Loan tab to free the rest.`;
}

export interface LoanDeps {
  hasBadge: (userId: string) => boolean;
  /** Writes to the admin log. Fire and forget. */
  log: (entry: { adminEmail: string; action: string; targetUserId: string; targetUsername: string; reason: string }) => void;
}
let deps: LoanDeps = { hasBadge: () => false, log: () => {} };
export function setLoanDeps(d: LoanDeps): void {
  deps = d;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function requestLoan(user: UserRecord, amountRaw: unknown, reasonRaw: unknown): Loan {
  if (user.isAdmin) throw new Error('Admin accounts cannot take loans.');
  if (user.suspended) throw new Error('Suspended accounts cannot take loans.');
  if (!deps.hasBadge(user.id)) throw new Error('Loans are only for players with the DEGEN badge.');
  const amount = cents(Number(amountRaw));
  if (!Number.isFinite(amount) || amount < LOAN_LIMITS.minUsd || amount > LOAN_LIMITS.maxUsd)
    throw new Error(`Choose an amount from $${LOAN_LIMITS.minUsd} to $${LOAN_LIMITS.maxUsd}.`);
  const open = openLoanOf(user.id);
  if (open) throw new Error(open.status === 'pending' ? 'You already have a loan request waiting for approval.' : 'Repay your current loan before asking for a new one.');
  const reason = typeof reasonRaw === 'string' ? reasonRaw.trim().slice(0, LOAN_LIMITS.reasonChars) : '';
  const loan: Loan = {
    id: `loan_${crypto.randomUUID().slice(0, 12)}`,
    userId: user.id,
    amountUsd: amount,
    owedUsd: 0,
    reason,
    status: 'pending',
    requestedAt: Date.now(),
    decidedAt: null,
    decidedBy: null,
    adminNote: '',
    closedAt: null,
  };
  loans.unshift(loan);
  persistSoon(loan);
  return loan;
}

export function cancelLoan(user: UserRecord, id: string): Loan {
  const loan = loans.find((l) => l.id === id && l.userId === user.id);
  if (!loan || loan.status !== 'pending') throw new Error('Only a request still waiting for approval can be cancelled.');
  loan.status = 'cancelled';
  loan.closedAt = Date.now();
  persistSoon(loan);
  return loan;
}

function saveUserAndTx(user: UserRecord, tx: ReturnType<typeof recordTransaction>) {
  saveNow();
  if (isDbLoaded()) {
    void upsertUserDb(user).catch((e) => console.error('[loans] user save failed:', e));
    void upsertTransactionDb(tx).catch((e) => console.error('[loans] tx save failed:', e));
  }
  notifyUserWalletUpdated(user.id);
}

function tell(userId: string, title: string, message: string) {
  const id = `ntf_loan_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
  notifyUserTransactionEvent(userId, { id, txId: id, type: 'admin', status: 'approved', amount: 0, title, message, createdAt: Date.now() });
}

/** Admin approves: the full amount goes to the player's Main Wallet. */
export function approveLoan(admin: UserRecord, id: string, noteRaw: unknown): Loan {
  const loan = loans.find((l) => l.id === id);
  if (!loan || loan.status !== 'pending') throw new Error('This request was already decided.');
  const user = store.users[loan.userId];
  if (!user) throw new Error('Player not found.');
  if (user.suspended) throw new Error('This player is suspended.');
  loan.status = 'active';
  loan.owedUsd = loan.amountUsd;
  loan.decidedAt = Date.now();
  loan.decidedBy = admin.email;
  loan.adminNote = typeof noteRaw === 'string' ? noteRaw.trim().slice(0, LOAN_LIMITS.noteChars) : '';
  const amount = roundCrypto('USDT', loan.amountUsd);
  user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) + amount);
  const tx = recordTransaction(user.id, 'admin_adjustment', 'USDT', amount, `Loan paid out: +${amount.toFixed(2)} USDT -> Main Wallet (no interest)`, {
    walletType: 'main',
    status: 'approved',
    reviewedBy: admin.email,
  });
  saveUserAndTx(user, tx);
  persistSoon(loan);
  deps.log({ adminEmail: admin.email, action: 'LOAN_APPROVED_PAID', targetUserId: user.id, targetUsername: user.username, reason: `Loan ${loan.id}: $${amount.toFixed(2)} paid to Main Wallet${loan.adminNote ? ` · ${loan.adminNote}` : ''}` });
  tell(user.id, 'Loan approved', `Your $${amount.toFixed(2)} loan is approved and in your Main Wallet. It is repaid from your next deposits, or from the Loan tab.`);
  return loan;
}

export function rejectLoan(admin: UserRecord, id: string, noteRaw: unknown): Loan {
  const loan = loans.find((l) => l.id === id);
  if (!loan || loan.status !== 'pending') throw new Error('This request was already decided.');
  loan.status = 'rejected';
  loan.decidedAt = Date.now();
  loan.closedAt = loan.decidedAt;
  loan.decidedBy = admin.email;
  loan.adminNote = typeof noteRaw === 'string' ? noteRaw.trim().slice(0, LOAN_LIMITS.noteChars) : '';
  persistSoon(loan);
  const user = store.users[loan.userId];
  deps.log({ adminEmail: admin.email, action: 'LOAN_REJECTED', targetUserId: loan.userId, targetUsername: user?.username ?? 'unknown', reason: `Loan ${loan.id}: $${loan.amountUsd.toFixed(2)} request rejected${loan.adminNote ? ` · ${loan.adminNote}` : ''}` });
  tell(loan.userId, 'Loan request declined', `Your $${loan.amountUsd.toFixed(2)} loan request was declined.${loan.adminNote ? ` Note: ${loan.adminNote}` : ''}`);
  return loan;
}

/** Takes up to `available` from the Main Wallet towards the active loan. Returns what was repaid. */
function repay(user: UserRecord, available: number, source: 'deposit' | 'manual', by: string): number {
  const loan = loans.find((l) => l.userId === user.id && l.status === 'active');
  if (!loan) return 0;
  const take = cents(Math.min(loan.owedUsd, available, user.balances.USDT || 0));
  if (take <= 0) return 0;
  user.balances.USDT = roundCrypto('USDT', (user.balances.USDT || 0) - take);
  loan.owedUsd = cents(loan.owedUsd - take);
  if (loan.owedUsd <= 0) {
    loan.owedUsd = 0;
    loan.status = 'repaid';
    loan.closedAt = Date.now();
  }
  const tx = recordTransaction(
    user.id,
    'admin_adjustment',
    'USDT',
    -take,
    `Loan repayment${source === 'deposit' ? ' from deposit' : ''}: -${take.toFixed(2)} USDT${loan.status === 'repaid' ? ' (loan fully repaid)' : ` ($${loan.owedUsd.toFixed(2)} left)`}`,
    { walletType: 'main', status: 'approved' }
  );
  saveUserAndTx(user, tx);
  persistSoon(loan);
  deps.log({
    adminEmail: by,
    action: source === 'deposit' ? 'LOAN_REPAID_FROM_DEPOSIT' : 'LOAN_REPAID_BY_PLAYER',
    targetUserId: user.id,
    targetUsername: user.username,
    reason: `Loan ${loan.id}: $${take.toFixed(2)} repaid, $${loan.owedUsd.toFixed(2)} left`,
  });
  return take;
}

/** Called after every credited deposit. */
export function repayFromDeposit(user: UserRecord, creditedUsd: number): number {
  const taken = repay(user, creditedUsd, 'deposit', 'system');
  if (taken > 0) {
    const left = owedBy(user.id);
    tell(user.id, 'Loan repayment', `$${taken.toFixed(2)} of your deposit went to your loan. ${left > 0 ? `$${left.toFixed(2)} left to repay.` : 'Your loan is fully repaid.'}`);
  }
  return taken;
}

export function repayManually(user: UserRecord, amountRaw: unknown): number {
  const amount = cents(Number(amountRaw));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount to repay.');
  if (!loans.some((l) => l.userId === user.id && l.status === 'active')) throw new Error('You have no loan to repay.');
  if ((user.balances.USDT || 0) + 1e-9 < Math.min(amount, owedBy(user.id))) throw new Error('Not enough in your Main Wallet.');
  return repay(user, amount, 'manual', user.email);
}

/** Admin closes an active loan and forgives what is left. */
export function forgiveLoan(admin: UserRecord, id: string, noteRaw: unknown): Loan {
  const loan = loans.find((l) => l.id === id);
  if (!loan || loan.status !== 'active') throw new Error('Only an unpaid loan can be closed.');
  const left = loan.owedUsd;
  loan.owedUsd = 0;
  loan.status = 'forgiven';
  loan.closedAt = Date.now();
  const note = typeof noteRaw === 'string' ? noteRaw.trim().slice(0, LOAN_LIMITS.noteChars) : '';
  if (note) loan.adminNote = note;
  persistSoon(loan);
  const user = store.users[loan.userId];
  notifyUserWalletUpdated(loan.userId);
  deps.log({ adminEmail: admin.email, action: 'LOAN_FORGIVEN', targetUserId: loan.userId, targetUsername: user?.username ?? 'unknown', reason: `Loan ${loan.id}: closed with $${left.toFixed(2)} forgiven${note ? ` · ${note}` : ''}` });
  return loan;
}

type Mw = (req: Request, res: Response, next: () => void) => void;
type Req = Request & { authUser?: UserRecord };

const publicLoan = (l: Loan) => ({
  id: l.id,
  amountUsd: l.amountUsd,
  owedUsd: l.owedUsd,
  reason: l.reason,
  status: l.status,
  requestedAt: l.requestedAt,
  decidedAt: l.decidedAt,
  adminNote: l.status === 'rejected' ? l.adminNote : '',
  closedAt: l.closedAt,
});

export function registerLoanRoutes(
  router: Router,
  r: { requireAuth: Mw; requireAdmin: Mw; sanitizeUser: (u: UserRecord) => unknown }
): void {
  const run = (fn: (req: Req, res: Response) => void | Promise<void>) => async (req: Req, res: Response) => {
    try {
      await fn(req, res);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Something went wrong.' });
    }
  };

  router.get('/loans/me', r.requireAuth, run((req, res) => {
    const u = req.authUser!;
    res.json({
      eligible: deps.hasBadge(u.id) && !u.isAdmin,
      limits: LOAN_LIMITS,
      owedUsd: owedBy(u.id),
      open: openLoanOf(u.id) ? publicLoan(openLoanOf(u.id)!) : null,
      history: loansOf(u.id).map(publicLoan),
    });
  }));

  router.post('/loans/request', r.requireAuth, run((req, res) => {
    const b = (req.body ?? {}) as { amountUsd?: unknown; reason?: unknown };
    const loan = requestLoan(req.authUser!, b.amountUsd, b.reason);
    res.json({ loan: publicLoan(loan) });
  }));

  router.post('/loans/:id/cancel', r.requireAuth, run((req, res) => {
    res.json({ loan: publicLoan(cancelLoan(req.authUser!, String(req.params.id))) });
  }));

  router.post('/loans/repay', r.requireAuth, run((req, res) => {
    const u = req.authUser!;
    const repaid = repayManually(u, (req.body ?? {}).amountUsd);
    res.json({ repaidUsd: repaid, owedUsd: owedBy(u.id), user: r.sanitizeUser(u) });
  }));

  router.get('/admin/loans', r.requireAdmin, run((_req, res) => {
    const rows = loans.slice(0, 300).map((l) => ({ ...l, username: store.users[l.userId]?.username ?? 'unknown' }));
    const owedTotal = loans.filter((l) => l.status === 'active').reduce((s, l) => s + l.owedUsd, 0);
    res.json({ loans: rows, owedTotalUsd: cents(owedTotal), pending: loans.filter((l) => l.status === 'pending').length });
  }));

  router.post('/admin/loans/:id/approve', r.requireAdmin, run((req, res) => {
    res.json({ loan: approveLoan(req.authUser!, String(req.params.id), (req.body ?? {}).note) });
  }));
  router.post('/admin/loans/:id/reject', r.requireAdmin, run((req, res) => {
    res.json({ loan: rejectLoan(req.authUser!, String(req.params.id), (req.body ?? {}).note) });
  }));
  router.post('/admin/loans/:id/forgive', r.requireAdmin, run((req, res) => {
    res.json({ loan: forgiveLoan(req.authUser!, String(req.params.id), (req.body ?? {}).note) });
  }));
}
