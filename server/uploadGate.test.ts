import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { uploadGate } from './uploadGate.ts';

test('only a few uploads run at once, and a finished one frees its place', () => {
  const gate = uploadGate(2);
  const send = (method = 'POST') => {
    const res = Object.assign(new EventEmitter(), { code: 200, status(c: number) { this.code = c; return this; }, set() { return this; }, json() { return this; } });
    let passed = false;
    gate({ method } as any, res as any, () => { passed = true; });
    return { res, passed };
  };
  const first = send();
  assert.ok(first.passed && send().passed);
  assert.equal(send().res.code, 503);
  assert.ok(send('GET').passed, 'checking the status is never held back');
  first.res.emit('close');
  assert.ok(send().passed);
});
