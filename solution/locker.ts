export type Size = 'S' | 'M' | 'L';

export type Action =
  | { type: 'deposit'; at: number; parcelId: string; size: Size; wait?: boolean }
  | { type: 'collect'; at: number; code: string | undefined }
  | { type: 'sweep'; at: number }
  | { type: 'fault'; at?: number; lockerId: string };

export type Result = {
  ok: boolean;
  error?: string;
  lockerId?: string;
  code?: string;
  parcelId?: string;
  fee?: number;
  returned?: string[];
  movedTo?: string | null;
  queued?: boolean;
};

export type Assigned = { parcelId: string; lockerId: string; code: string };

const HOUR = 3_600_000;
const FREE_FOR = 48 * HOUR;
const EXPIRES_AFTER = 7 * 24 * HOUR;
const RANK: Record<Size, number> = { S: 0, M: 1, L: 2 };

type Locker = { id: string; size: Size; parcel: Parcel | null; faulty: boolean };
type Parcel = { id: string; size: Size; code: string; storedAt: number; locker: Locker };
type Waiting = { id: string; size: Size };

export const feeFor = (age: number): number => Math.max(0, Math.ceil((age - FREE_FOR) / (24 * HOUR)));
const isExpired = (p: Parcel, at: number): boolean => at - p.storedAt > EXPIRES_AFTER;

export function createLockerBank(config: { id: string; size: Size }[]) {
  const lockers: Locker[] = config.map(({ id, size }) => ({ id, size, parcel: null, faulty: false }));
  const byCode = new Map<string, Parcel>();
  const stored = new Map<string, Parcel>();
  let waiting: Waiting[] = [];
  const listeners = new Set<(e: Assigned) => void>();
  let nextCode = 1000; // only ever goes up, so a code is never shared

  const smallestFree = (size: Size): Locker | undefined =>
    lockers
      .filter((l) => !l.faulty && !l.parcel && RANK[l.size] >= RANK[size])
      .sort((a, b) => RANK[a.size] - RANK[b.size])[0];

  function store(id: string, size: Size, locker: Locker, at: number): Parcel {
    const parcel: Parcel = { id, size, locker, storedAt: at, code: `C${nextCode++}` };
    locker.parcel = parcel;
    byCode.set(parcel.code, parcel);
    stored.set(id, parcel);
    return parcel;
  }

  function remove(p: Parcel): void {
    p.locker.parcel = null;
    byCode.delete(p.code);
    stored.delete(p.id);
  }

  // The one place a freed locker is offered to the waiting list.
  function fill(at: number): Assigned[] {
    const events: Assigned[] = [];
    const left: Waiting[] = [];
    for (const w of waiting) {
      const locker = smallestFree(w.size);
      if (!locker) {
        left.push(w);
        continue;
      }
      const p = store(w.id, w.size, locker, at);
      events.push({ parcelId: p.id, lockerId: locker.id, code: p.code });
    }
    waiting = left;
    return events;
  }

  // Called only after all state is updated, so a throwing or re-entrant listener is harmless.
  function emit(events: Assigned[]): void {
    for (const e of events) {
      for (const listener of [...listeners]) {
        try {
          listener(e);
        } catch (error) {
          console.error(error);
        }
      }
    }
  }

  const handlers: { [K in Action['type']]: (a: Extract<Action, { type: K }>) => Result } = {
    deposit({ parcelId, size, at, wait }) {
      if (stored.has(parcelId) || waiting.some((w) => w.id === parcelId)) return { ok: false, error: 'duplicate' };
      const locker = smallestFree(size);
      if (locker) {
        const p = store(parcelId, size, locker, at);
        return { ok: true, lockerId: locker.id, code: p.code };
      }
      if (!wait) return { ok: false, error: 'no locker' };
      waiting.push({ id: parcelId, size });
      return { ok: true, queued: true };
    },

    collect({ code, at }) {
      const p = code === undefined ? undefined : byCode.get(code);
      if (!p) return { ok: false, error: 'bad code' };
      if (isExpired(p, at)) return { ok: false, error: 'expired' };
      remove(p);
      emit(fill(at));
      return { ok: true, parcelId: p.id, lockerId: p.locker.id, fee: feeFor(at - p.storedAt) };
    },

    sweep({ at }) {
      const expired = [...stored.values()].filter((p) => isExpired(p, at));
      expired.forEach(remove);
      emit(fill(at));
      return { ok: true, returned: expired.map((p) => p.id) };
    },

    fault({ lockerId, at }) {
      const bad = lockers.find((l) => l.id === lockerId);
      if (!bad) return { ok: false, error: 'no such locker' };
      bad.faulty = true;
      const p = bad.parcel;
      const target = p && smallestFree(p.size);
      if (!p || !target) return { ok: true, movedTo: null };
      bad.parcel = null;
      target.parcel = p;
      p.locker = target;
      return { ok: true, movedTo: target.id };
    },
  };

  function process(a: Action): Result {
    if (!Object.hasOwn(handlers, a.type)) return { ok: false, error: 'unknown action' };
    const handler = handlers[a.type] as (action: Action) => Result;
    return handler(a);
  }

  function onAssigned(listener: (e: Assigned) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return { process, onAssigned };
}
