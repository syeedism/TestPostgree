import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, passwordResetTokenMatches, signPasswordResetToken, verifyPasswordResetToken } from './cryptoUtils.ts';

test('reset token round trip and single use', () => {
  const oldHash = hashPassword('old-password-1');
  const token = signPasswordResetToken('usr_1', oldHash);
  const claim = verifyPasswordResetToken(token);
  assert.equal(claim?.userId, 'usr_1');
  assert.equal(passwordResetTokenMatches(claim!.fingerprint, oldHash), true);
  // once the password changes, the same link no longer matches
  assert.equal(passwordResetTokenMatches(claim!.fingerprint, hashPassword('new-password-2')), false);
});

test('tampered, garbage and session-style tokens are rejected', () => {
  const token = signPasswordResetToken('usr_1', 'h');
  const [data, sig] = token.split('.');
  assert.equal(verifyPasswordResetToken(`${data}.${sig.slice(0, -2)}xx`), null);
  const forged = Buffer.from(JSON.stringify({ p: 'pwreset', u: 'usr_2', f: 'x', exp: Date.now() + 1e6 })).toString('base64url');
  assert.equal(verifyPasswordResetToken(`${forged}.${sig}`), null);
  assert.equal(verifyPasswordResetToken(''), null);
  assert.equal(verifyPasswordResetToken('abc'), null);
});

test('expired token is rejected', () => {
  const realNow = Date.now;
  const token = signPasswordResetToken('usr_1', 'h');
  Date.now = () => realNow() + 31 * 60 * 1000;
  try {
    assert.equal(verifyPasswordResetToken(token), null);
  } finally {
    Date.now = realNow;
  }
});
