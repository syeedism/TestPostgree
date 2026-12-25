import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickForDelete } from './chatDeleteCore.ts';

const rows = [{ id: 'a' }, { id: 'b' }];

test('only the named messages, or all of them when asked', () => {
  const one = pickForDelete(rows, { message_ids: ['b'] });
  assert.ok(one.ok);
  assert.deepEqual(one.rows, [{ id: 'b' }]);
  const all = pickForDelete(rows, { all: true });
  assert.ok(all.ok && all.rows.length === 2);
});

test('unclear requests delete nothing', () => {
  for (const bad of [{}, { message_ids: [] }, { message_ids: ['x'] }, { message_ids: ['a', 'x'] }, { all: 'yes' }, { all: true, message_ids: ['a'] }]) {
    assert.equal(pickForDelete(rows, bad).ok, false, JSON.stringify(bad));
  }
});
