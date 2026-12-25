import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockerBank, type Assigned } from './locker.ts';

test('a waiting parcel moves in when a locker is freed', () => {
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  const seen: Assigned[] = [];
  b.onAssigned((e) => seen.push(e));
  const first = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  assert.equal(b.process({ type: 'deposit', parcelId: 'b', size: 'S', wait: true, at: 1 }).queued, true);
  b.process({ type: 'collect', code: first.code, at: 2 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.parcelId, 'b');
  assert.equal(seen[0]?.lockerId, 'S1');
  assert.equal(b.process({ type: 'collect', code: seen[0]?.code, at: 3 }).parcelId, 'b');
});
