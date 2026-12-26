import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from './store.ts';
import {
  approveLoan,
  cancelLoan,
  forgiveLoan,
  loanBlockReason,
  withdrawableUsd,
  owedBy,
  rejectLoan,
  repayFromDeposit,
  repayManually,
  requestLoan,
  setLoanDeps,
  useLoansMemoryOnly,
} from './loans.ts';
import type { UserRecord } from './types.ts';

useLoansMemoryOnly();
const logs: string[] = [];
const holders = new Set(['u_degen']);
setLoanDeps({ hasBadge: (id) => holders.has(id), log: (e) => void logs.push(e.action) });

const mk = (id: string, extra: Partial<UserRecord> = {}): UserRecord => {
  const u = { id, username: id, email: `${id}@t`, isAdmin: false, suspended: false, balances: { USDT: 0 }, ...extra } as unknown as UserRecord;
  store.users[id] = u;
  return u;
};
const admin = mk('u_admin', { isAdmin: true });

test('only DEGEN holders can ask, within $10 to $500, one at a time', () => {
  const plain = mk('u_plain');
  const p = mk('u_degen');
  assert.throws(() => requestLoan(plain, 50, ''), /DEGEN/);
  assert.throws(() => requestLoan(p, 5, ''), /\$10 to \$500/);
  assert.throws(() => requestLoan(p, 501, ''), /\$10 to \$500/);
  const loan = requestLoan(p, 100, 'rent');
  assert.equal(loan.status, 'pending');
  assert.throws(() => requestLoan(p, 50, ''), /waiting/);
  cancelLoan(p, loan.id);
  assert.equal(loan.status, 'cancelled');
});

test('approve pays the Main Wallet, holds back what is owed, deposits repay it', () => {
  const p = store.users['u_degen'];
  p.balances.USDT = 0;
  const loan = requestLoan(p, 100, '');
  approveLoan(admin, loan.id, 'ok');
  assert.equal(p.balances.USDT, 100);
  assert.equal(owedBy(p.id), 100);
  // $100 in the wallet, $100 owed: nothing free. With $300 in the wallet, $200 is free.
  assert.match(loanBlockReason(p, 1) ?? '', /up to \$0\.00/);
  p.balances.USDT = 300;
  assert.equal(withdrawableUsd(p), 200);
  assert.equal(loanBlockReason(p, 200), null);
  assert.match(loanBlockReason(p, 200.01) ?? '', /owe \$100\.00.*up to \$200\.00/);
  p.balances.USDT = 100;
  assert.throws(() => approveLoan(admin, loan.id, ''), /already decided/);
  assert.throws(() => requestLoan(p, 50, ''), /Repay/);

  // A $30 deposit is credited, then fully taken by the loan.
  p.balances.USDT += 30;
  assert.equal(repayFromDeposit(p, 30), 30);
  assert.equal(owedBy(p.id), 70);
  assert.equal(p.balances.USDT, 100);

  // A $200 deposit only takes what is owed.
  p.balances.USDT += 200;
  assert.equal(repayFromDeposit(p, 200), 70);
  assert.equal(owedBy(p.id), 0);
  assert.equal(loan.status, 'repaid');
  assert.equal(p.balances.USDT, 230);
  assert.equal(loanBlockReason(p, 230), null);
  assert.ok(logs.includes('LOAN_APPROVED_PAID') && logs.includes('LOAN_REPAID_FROM_DEPOSIT'));
});

test('manual repay, reject and forgive', () => {
  const p = store.users['u_degen'];
  const r = requestLoan(p, 20, '');
  rejectLoan(admin, r.id, 'not now');
  assert.equal(r.status, 'rejected');

  p.balances.USDT = 0;
  const loan = requestLoan(p, 50, '');
  approveLoan(admin, loan.id, '');
  assert.throws(() => repayManually(p, 0), /amount/);
  assert.equal(repayManually(p, 20), 20);
  assert.equal(owedBy(p.id), 30);
  p.balances.USDT = 5;
  assert.throws(() => repayManually(p, 30), /Not enough/);
  forgiveLoan(admin, loan.id, 'goodwill');
  assert.equal(loan.status, 'forgiven');
  assert.equal(owedBy(p.id), 0);
  assert.ok(logs.includes('LOAN_REJECTED') && logs.includes('LOAN_REPAID_BY_PLAYER') && logs.includes('LOAN_FORGIVEN'));
});

test('no deposit hook effect without a loan', () => {
  const p = mk('u_other');
  p.balances.USDT = 10;
  assert.equal(repayFromDeposit(p, 10), 0);
  assert.equal(p.balances.USDT, 10);
});
