import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockerBank } from './locker.ts';

const HOUR = 3_600_000;
const bank = () =>
  createLockerBank([
    { id: 'L1', size: 'L' },
    { id: 'S1', size: 'S' },
    { id: 'M1', size: 'M' },
  ]);

test('deposit and collect', () => {
  const b = bank();
  const d = b.process({ type: 'deposit', parcelId: 'a', size: 'L', at: 0 });
  assert.equal(d.lockerId, 'L1');
  const c = b.process({ type: 'collect', code: d.code, at: HOUR });
  assert.equal(c.parcelId, 'a');
  assert.equal(c.fee, 0);
});

test('a parcel gets the smallest locker that fits', () => {
  const b = bank();
  assert.equal(b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 }).lockerId, 'S1');
  assert.equal(b.process({ type: 'deposit', parcelId: 'b', size: 'M', at: 0 }).lockerId, 'M1');
});

test('the same parcel cannot be stored twice', () => {
  const b = bank();
  b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  assert.equal(b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 1 }).ok, false);
});

test('48 hours exactly is free', () => {
  const b = bank();
  const d = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  assert.equal(b.process({ type: 'collect', code: d.code, at: 48 * HOUR }).fee, 0);
});

test('sweep returns every expired parcel', () => {
  const b = bank();
  for (const id of ['a', 'b', 'c']) b.process({ type: 'deposit', parcelId: id, size: 'S', at: 0 });
  assert.deepEqual(b.process({ type: 'sweep', at: 200 * HOUR }).returned, ['a', 'b', 'c']);
});

test('a faulty locker is never used again', () => {
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  const d = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  b.process({ type: 'fault', lockerId: 'S1' });
  assert.equal(b.process({ type: 'collect', code: d.code, at: 1 }).ok, true);
  assert.equal(b.process({ type: 'deposit', parcelId: 'b', size: 'S', at: 2 }).ok, false);
});
