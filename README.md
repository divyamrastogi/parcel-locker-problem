# Parcel lockers

The code behind a bank of parcel lockers, in TypeScript. It works for the simple cases, has bugs, and
is hard to change. Your job is to improve it.

```
starter/    locker.ts, stage1.test.ts, stage3.test.ts
```

Needs Node 22.18 or newer (runs TypeScript directly, no install). Run:

```
node --test starter/stage1.test.ts
node --test starter/stage3.test.ts
```

Optional type check: `npm install && npm run typecheck`.

## Rules

- A locker has a size: `S`, `M` or `L`. A parcel fits a locker of its size or larger.
- `deposit` puts a parcel in the **smallest** free locker that fits and returns a pickup `code`.
  A parcel id that is already stored is refused. If nothing fits, it is refused.
- A pickup code identifies exactly one stored parcel.
- `collect` with a valid code frees the locker and returns the `fee`. The first 48 hours are free
  (48 hours exactly is still free). After that the fee is 1 per started 24 hours.
- A parcel can be collected up to and including 7 days after deposit. After that it is expired:
  `collect` is refused.
- `sweep` removes every expired parcel, frees their lockers and returns their ids.
- `fault` takes a locker out of service for good. If it holds a parcel, move the parcel to the smallest
  free locker that fits, keeping its code. If there is none, it stays where it is and can still be collected.
- A refused action changes nothing.

All times (`at`) are in milliseconds and never go backwards.

## Stage 1: make `stage1.test.ts` pass

The tests do not cover every rule above. Add tests where you think they are needed.

## Stage 2: restructure

Make the code easy to extend, with the tests still passing. No `any`.

## Stage 3: waiting list

- `deposit` may carry `wait: true`. If no locker fits, the parcel joins a waiting list and the result is
  `{ ok: true, queued: true }`. A waiting parcel cannot be deposited again.
- Whenever a locker becomes free, the parcel that has waited longest **among those that fit it** moves in.
- `bank.onAssigned(listener)` calls `listener({ parcelId, lockerId, code })` when that happens, and
  returns a function that unsubscribes.
- Fees and the 7 days count from when the parcel enters a locker.

`stage3.test.ts` has one example. Write the other tests you would want.
