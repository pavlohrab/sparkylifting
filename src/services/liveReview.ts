/**
 * What a tap on the review once a week changes, and takes back. A routine only changes by `take`.
 */
import { dayBefore, momentOf } from "../core/body";
import { keyOf } from "../core/dayPlan";
import { findOne } from "../core/review";
import type { Said } from "../core/review";
import { change } from "../core/reviewOffer";
import type { Routine } from "../core/routineTypes";
import { addLog } from "../log";
import { written } from "./livePlan";
import type { Lighter, ReviewItem, ReviewServices } from "./reviewTypes";
import { readTraining } from "./liveSettings";
import type { LocalStore } from "./store/storeTypes";
import { isWorkout } from "./workoutRow";
import {
  exercisesOf,
  held,
  LIGHTER,
  mayBring,
  mondayOf,
  reviewOf,
  lighterOf,
  ROW,
  saved,
  workouts,
} from "./reviewFind";
import type { Saved, Sources } from "./reviewFind";

type Made = Pick<ReviewItem, "key" | "offer">;
type Log = { base: Routine; made: Made[]; after: string };

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

export function liveReview(
  store: LocalStore,
  sources: Sources,
  now: () => string = () => new Date().toISOString(),
): ReviewServices {
  const { body, routines } = sources;
  const today = () => momentOf(new Date(now())).day;
  /** The Undo of each answer of this app start, for a second tap. */
  const taken = new Map<string, { what: string; undo(): Promise<void> }>();
  /**
   * The changes that each routine got and still has, and the routine before and after them. An Undo
   * in any order makes the others again on `base`.
   */
  const logs = new Map<string, Log>();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
    lastWrites.set(
      store,
      run.catch(() => {}),
    );
    return run;
  }

  async function update(changed: (old: Saved) => Saved): Promise<void> {
    for (;;) {
      const row = await store.row(ROW.kind, ROW.id);
      const value = changed(await saved(store));
      if (await written(store, [{ ...ROW, value, ifChange: row?.change ?? 0 }])) return;
    }
  }

  /** The answer of `key` as it was before, unless there is a newer one. */
  function saidBack(now: Said, before: Said, key: string, day: string): Said {
    if (now[key] !== day) return now;
    const rest = Object.fromEntries(Object.entries(now).filter(([each]) => each !== key));
    const old = before[key];
    return old === undefined ? rest : { ...rest, [key]: old };
  }

  /**
   * The routine and its unsaved changes, both without the change. `undo` alone is for a routine that
   * was edited since, because it keeps the edits.
   */
  async function changeBack(id: string, mine: Made, undo: (r: Routine) => Routine): Promise<void> {
    const routine = (await routines.list()).find((each) => each.id === id);
    if (!routine) return;
    const draft = (await routines.drafts()).find((each) => each.id === id);
    const log = logs.get(id);
    const isAsLeft = log?.made.includes(mine) && log.after === JSON.stringify(routine);
    const made = isAsLeft ? log!.made.filter((each) => each !== mine) : null;
    const back = made
      ? made.reduce((r, { key, offer }) => change(r, key, offer).routine, log!.base)
      : undo(routine);
    await routines.save(back);
    if (made) logs.set(id, { base: log!.base, made, after: JSON.stringify(back) });
    // `save` forgets the draft
    if (draft) await routines.keepDraft(undo(draft));
  }

  async function takeNow(item: ReviewItem): Promise<{ undo(): Promise<void> }> {
    const day = today();
    const { key, routineId, offer } = item;
    const what = JSON.stringify([routineId, offer, day]);
    const state = await saved(store);
    const last = taken.get(key);
    if (last?.what === what && state.said[key] === day) return { undo: last.undo };

    // All is asked again, because the body and the routine can have changed since the review
    const routine = (await routines.list()).find((each) => each.id === routineId);
    const e = routine && exercisesOf(routine).find((each) => keyOf(each) === key);
    const isDrafted = (await routines.drafts()).some(({ id }) => id === routineId);
    const fits =
      routine &&
      !isDrafted &&
      JSON.stringify(e) === JSON.stringify(item.now) &&
      findOne(await workouts(sources, store), item.now, routineId, state.said, day, day) !== null &&
      !(await held(sources, routine, day)).has(key) &&
      (await mayBring(sources, routine, offer, day));
    if (!fits) throw new Error("This change no longer fits");
    const done = change(routine, key, offer);
    if (done.routine === routine) throw new Error("This change no longer fits");

    const to = offer.kind === "swap" ? offer.to : null;
    // The answer first, so that a failed save can't lead to a second change
    await update((old) => ({
      ...old,
      said: { ...old.said, [key]: day },
      swapped: to ? [...old.swapped, to] : old.swapped,
    }));
    const forget = () =>
      update((old) => ({
        ...old,
        said: saidBack(old.said, state.said, key, day),
        swapped: old.swapped.filter((id) => id !== to || state.swapped.includes(id)),
      }));
    try {
      await routines.save(done.routine);
    } catch (error) {
      await forget();
      throw error;
    }
    const mine = { key, offer };
    const log = logs.get(routineId);
    const goesOn = log?.after === JSON.stringify(routine);
    logs.set(routineId, {
      base: goesOn ? log!.base : routine,
      made: goesOn ? [...log!.made, mine] : [mine],
      after: JSON.stringify(done.routine),
    });
    let isUndone = false;
    const undo = () =>
      inTurn(async () => {
        if (isUndone) return;
        await changeBack(routineId, mine, done.undo);
        await forget();
        isUndone = true;
        taken.delete(key);
      });
    taken.set(key, { what, undo });
    return { undo };
  }

  async function makeLighterNow({ routineId }: Lighter): Promise<{ undo(): Promise<void> }> {
    const day = today();
    const what = JSON.stringify([routineId, day]);
    const state = await saved(store);
    const last = taken.get(LIGHTER);
    if (last?.what === what && state.said[LIGHTER] === day) return { undo: last.undo };

    const lighter = { routineId, at: now() };
    await update((old) => ({ ...old, lighter, said: { ...old.said, [LIGHTER]: day } }));
    const undo = () =>
      inTurn(async () => {
        await update((old) =>
          old.lighter?.at !== lighter.at
            ? old
            : {
                ...old,
                lighter: state.lighter,
                said: saidBack(old.said, state.said, LIGHTER, day),
              },
        );
        taken.delete(LIGHTER);
      });
    taken.set(LIGHTER, { what, undo });
    return { undo };
  }

  async function lighterNow(): Promise<Lighter | null> {
    const { lighter } = await saved(store);
    if (!lighter) return null;
    const { routineId, at } = lighter;
    const routine = (await routines.list()).find((each) => each.id === routineId);
    if (!routine) return null;
    // A workout over midnight has the day of its start
    const since = dayBefore(momentOf(new Date(at)).day, 1);
    const isOver = (await store.workoutsSince(since))
      .filter(isWorkout)
      .some((done) => done.routineId === routineId && Date.parse(done.finishedAt) > Date.parse(at));
    return isOver ? null : lighterOf(routine, await body.read(today()));
  }

  return {
    read: async (day) => {
      try {
        if (!(await readTraining(store)).suggest) return null;
        return await reviewOf(sources, store, day);
      } catch (error) {
        addLog(`[Lifting] Could not work out the weekly review: ${error}`, "ERROR");
        return null;
      }
    },
    take: (item) => inTurn(() => takeNow(item)),
    makeLighter: (lighter) => inTurn(() => makeLighterNow(lighter)),
    lighter: async () => {
      try {
        return await lighterNow();
      } catch (error) {
        addLog(`[Lifting] Could not read the weekly review: ${error}`, "ERROR");
        return null;
      }
    },
    dropLighter: () =>
      inTurn(() =>
        update((old) => {
          const { [LIGHTER]: answered, ...others } = old.said;
          // Done closed the week of this answer already, and that stays
          const isClosed = !answered || old.closed === mondayOf(answered);
          return { ...old, lighter: null, said: isClosed ? old.said : others };
        }),
      ),
    close: (keys, day) =>
      inTurn(() =>
        update((old) => ({
          ...old,
          closed: mondayOf(day),
          said: { ...old.said, ...Object.fromEntries(keys.map((key) => [key, day])) },
        })),
      ),
  };
}
