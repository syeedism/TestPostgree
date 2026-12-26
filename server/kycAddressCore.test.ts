import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAddressForm } from './kycAddressCore.ts';

const now = Date.parse('2026-12-26T12:00:00Z');
const good = { address: '12 Sea Road', city: 'Limassol', postcode: '3040', country: 'Cyprus', docType: 'utility_bill', issuedOn: '2026-11-30', attestationConfirmed: true };
const error = (change: Record<string, unknown>) => {
  const r = checkAddressForm({ ...good, ...change }, now);
  return 'error' in r ? r.error : null;
};

test('a recent, complete proof of address is accepted', () => assert.equal(error({}), null));

test('old, future or impossible dates are refused', () => {
  assert.match(error({ issuedOn: '2026-08-01' })!, /last 3 months/);
  assert.match(error({ issuedOn: '2027-01-05' })!, /future/);
  assert.match(error({ issuedOn: '2026-11-31' })!, /date on the document/);
});

test('missing details are refused', () => {
  assert.ok(error({ address: '' }));
  assert.ok(error({ docType: 'selfie' }));
  assert.ok(error({ attestationConfirmed: false }));
});
