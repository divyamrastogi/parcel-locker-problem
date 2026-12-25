export type Size = 'S' | 'M' | 'L';

export type Action = {
  type: string;
  at?: number;
  parcelId?: string;
  size?: Size;
  code?: string;
  lockerId?: string;
  wait?: boolean;
};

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

export function createLockerBank(lockers: { id: string; size: Size }[]) {
  const l: { id: string; size: Size; busy: boolean }[] = lockers.map((x) => ({ id: x.id, size: x.size, busy: false }));
  const p: { id: string; size: Size; code: string; locker: string; t: number }[] = [];

  function process(a: Action): Result {
    if (a.type === 'deposit') {
      let found = null;
      for (let i = 0; i < l.length; i++) {
        if (!l[i].busy) {
          if (a.size === 'S' || (a.size === 'M' && l[i].size !== 'S') || (a.size === 'L' && l[i].size === 'L')) {
            found = l[i];
            break;
          }
        }
      }
      if (found) {
        found.busy = true;
        const code = 'C' + (1000 + p.length);
        p.push({ id: a.parcelId!, size: a.size!, code: code, locker: found.id, t: a.at! });
        return { ok: true, lockerId: found.id, code: code };
      } else {
        return { ok: false, error: 'no locker' };
      }
    } else if (a.type === 'collect') {
      for (let i = 0; i < p.length; i++) {
        if (p[i].code === a.code) {
          const age = a.at! - p[i].t;
          if (age > 7 * 24 * 3600000) {
            return { ok: false, error: 'expired' };
          }
          let fee = 0;
          if (age >= 48 * 3600000) {
            fee = Math.floor((age - 48 * 3600000) / (24 * 3600000)) + 1;
          }
          for (let j = 0; j < l.length; j++) {
            if (l[j].id === p[i].locker) {
              l[j].busy = false;
            }
          }
          const x = p[i];
          p.splice(i, 1);
          return { ok: true, parcelId: x.id, lockerId: x.locker, fee: fee };
        }
      }
      return { ok: false, error: 'bad code' };
    } else if (a.type === 'sweep') {
      const out: string[] = [];
      for (let i = 0; i < p.length; i++) {
        if (a.at! - p[i].t >= 7 * 24 * 3600000) {
          for (let j = 0; j < l.length; j++) {
            if (l[j].id === p[i].locker) {
              l[j].busy = false;
            }
          }
          out.push(p[i].id);
          p.splice(i, 1);
        }
      }
      return { ok: true, returned: out };
    } else if (a.type === 'fault') {
      let bad = null;
      for (let j = 0; j < l.length; j++) {
        if (l[j].id === a.lockerId) bad = l[j];
      }
      if (!bad) return { ok: false, error: 'no such locker' };
      bad.busy = true;
      for (let i = 0; i < p.length; i++) {
        if (p[i].locker === bad.id) {
          for (let j = 0; j < l.length; j++) {
            if (!l[j].busy) {
              if (p[i].size === 'S' || (p[i].size === 'M' && l[j].size !== 'S') || (p[i].size === 'L' && l[j].size === 'L')) {
                l[j].busy = true;
                p[i].locker = l[j].id;
                return { ok: true, movedTo: l[j].id };
              }
            }
          }
        }
      }
      return { ok: true, movedTo: null };
    }
    return { ok: false, error: 'unknown action' };
  }

  // Stage 3
  function onAssigned(_listener: (e: Assigned) => void): () => void {
    return () => {};
  }

  return { process, onAssigned };
}
