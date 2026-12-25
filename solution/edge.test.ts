import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLockerBank, feeFor, type Assigned } from './locker.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const two = () =>
  createLockerBank([
    { id: 'S1', size: 'S' },
    { id: 'S2', size: 'S' },
  ]);

test('codes stay unique after a collect', () => {
  const b = two();
  const a = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  const second = b.process({ type: 'deposit', parcelId: 'b', size: 'S', at: 0 });
  b.process({ type: 'collect', code: a.code, at: 1 });
  const third = b.process({ type: 'deposit', parcelId: 'c', size: 'S', at: 2 });
  assert.notEqual(second.code, third.code);
  assert.equal(b.process({ type: 'collect', code: third.code, at: 3 }).parcelId, 'c');
});

test('at exactly 7 days a parcel is still collectable and not swept', () => {
  const b = two();
  const a = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  assert.deepEqual(b.process({ type: 'sweep', at: 7 * DAY }).returned, []);
  assert.equal(b.process({ type: 'collect', code: a.code, at: 7 * DAY }).ok, true);
});

test('fee boundaries', () => {
  assert.deepEqual([48 * HOUR, 48 * HOUR + 1, 72 * HOUR, 72 * HOUR + 1].map(feeFor), [0, 1, 1, 2]);
});

test('oldest parcel that fits wins, a bigger one in front does not block', () => {
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  const seen: Assigned[] = [];
  b.onAssigned((e) => seen.push(e));
  const a = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  b.process({ type: 'deposit', parcelId: 'big', size: 'L', wait: true, at: 1 });
  b.process({ type: 'deposit', parcelId: 'small', size: 'S', wait: true, at: 2 });
  assert.equal(b.process({ type: 'deposit', parcelId: 'small', size: 'S', at: 3 }).ok, false);
  b.process({ type: 'collect', code: a.code, at: 4 });
  assert.deepEqual(seen.map((e) => e.parcelId), ['small']);
});

test('sweep fills from the queue and the 7 days restart there', () => {
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  const seen: Assigned[] = [];
  b.onAssigned((e) => seen.push(e));
  b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  b.process({ type: 'deposit', parcelId: 'b', size: 'S', wait: true, at: 1 });
  b.process({ type: 'sweep', at: 8 * DAY });
  assert.equal(b.process({ type: 'collect', code: seen[0]?.code, at: 9 * DAY }).fee, 0);
});

test('a throwing listener and unsubscribe do not break the others', (t) => {
  t.mock.method(console, 'error', () => {});
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  const seen: string[] = [];
  b.onAssigned(() => {
    throw new Error('boom');
  });
  const stop = b.onAssigned((e) => {
    seen.push(e.parcelId);
    stop();
  });
  const a = b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  b.process({ type: 'deposit', parcelId: 'b', size: 'S', wait: true, at: 1 });
  assert.equal(b.process({ type: 'collect', code: a.code, at: 2 }).ok, true);
  assert.deepEqual(seen, ['b']);
});

test('sweep does not put a faulty locker back into service', () => {
  const b = createLockerBank([{ id: 'S1', size: 'S' }]);
  b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  b.process({ type: 'fault', lockerId: 'S1' });
  b.process({ type: 'sweep', at: 8 * DAY });
  assert.equal(b.process({ type: 'deposit', parcelId: 'b', size: 'S', at: 8 * DAY }).ok, false);
});

test('a moved parcel goes to the smallest locker that fits', () => {
  const b = createLockerBank([
    { id: 'L1', size: 'L' },
    { id: 'S1', size: 'S' },
    { id: 'S2', size: 'S' },
  ]);
  b.process({ type: 'deposit', parcelId: 'a', size: 'S', at: 0 });
  assert.equal(b.process({ type: 'fault', lockerId: 'S1' }).movedTo, 'S2');
});
