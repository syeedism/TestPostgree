/**
 * Withdrawal steps: pending -> processing -> approved ("processed").
 * "Processing" keeps status 'pending' (it still waits for the admin) and sets processingAt.
 * The player may cancel only before that, so the admin must mark it before sending money.
 */
import type { TransactionRecord } from './types.ts';

export function cancelError(
  tx: TransactionRecord | undefined,
  userId: string,
  suspended: boolean
): { status: number; error: string } | null {
  if (!tx || tx.userId !== userId || tx.type !== 'withdrawal') return { status: 404, error: 'Withdrawal request not found.' };
  if (suspended) return { status: 403, error: 'Account is suspended.' };
  if (tx.status !== 'pending') return { status: 409, error: 'This withdrawal is already closed.' };
  if (tx.processingAt) return { status: 409, error: 'This withdrawal is being processed and can no longer be cancelled.' };
  return null;
}

/** Why an admin decision is not allowed right now, or null. */
export function decisionError(tx: TransactionRecord, decision: string): string | null {
  // An automatic payment that may still go through must not also be refunded or paid by hand.
  if (tx.reviewedBy === 'auto-withdraw' && decision !== 'reject_no_refund') {
    return 'This withdrawal is being paid automatically. Wait; if it fails it comes back to you.';
  }
  if (decision === 'processing') {
    if (tx.type !== 'withdrawal') return 'Only withdrawals can be marked as processing.';
    if (tx.processingAt) return 'This withdrawal is already processing.';
  }
  if (decision === 'approve' && tx.type === 'withdrawal' && !tx.processingAt) {
    return 'Mark this withdrawal as processing first (decision "processing"), then send the money and mark it processed.';
  }
  return null;
}
