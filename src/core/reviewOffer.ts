/**
 * The one change that the weekly review offers for an exercise, how it goes into the routine, and
 * how it is taken back. What a pain or an injury leaves out or makes lighter gets no offer, and
 * nothing of that kind is offered.
 */
import { byId } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";
import type { Body } from "./body";
import { keyOf, stateToday } from "./dayPlan";
import { onlyPairs, removeExercise } from "./draft";
import type { Found } from "./review";
import { MOST_SETS, routineExercise } from "./routineTypes";
import type { Routine, RoutineExercise } from "./routineTypes";
import { similar } from "./similar";
import type { Lift } from "./targetTypes";
import { ladder } from "./variations";

export type Offer =
  | { kind: "rest"; seconds: number }
  | { kind: "sets"; sets: number }
  | { kind: "swap"; to: string }
  | { kind: "harder"; to: string };

/** `undo` takes back this change and keeps every later edit. */
export type Done = { routine: Routine; undo(now: Routine): Routine };

/** A lift that rests no longer than `upTo` seconds gets `to`. */
const REST = { compound: { upTo: 119, to: 120 }, other: { upTo: 60, to: 90 } };
const REVIEW_SETS = 5;

const exercisesOf = (routine: Routine): RoutineExercise[] =>
  routine.sport === "lift" ? routine.exercises : [];

/** The lifts of a program never change. */
const find = (list: RoutineExercise[], key: string): RoutineExercise | undefined =>
  list.find((each) => keyOf(each) === key && !each.program);

/** A muscle that is only tired or sore is gone in a few days, so it doesn't count. */
function isHeldBack(e: Lift, body: Body, today: string): boolean {
  const state = stateToday(e, body, today);
  return state !== null && state !== "tired" && state !== "sore";
}

/** `underGoal` says whether a main muscle of the exercise is under the weekly goal in the plan. */
export function offerFor(
  f: Found,
  routines: Routine[],
  body: Body,
  today: string,
  underGoal: (key: string) => boolean,
): Offer | null {
  const routine = routines.find(({ id }) => id === f.routineId);
  const e = routine && find(exercisesOf(routine), f.key);
  if (!routine || !e || isHeldBack(e, body, today)) return null;
  const allowed = (next: CatalogExercise) => !isHeldBack(routineExercise(next), body, today);
  if (f.kind === "easy") return harderStep(f.key, exercisesOf(routine), allowed);

  const known = e.catalogId ? byId(e.catalogId) : undefined;
  const rest = known?.mechanic === "compound" ? REST.compound : REST.other;
  if (e.supersetGroup === null && e.restSeconds <= rest.upTo)
    return { kind: "rest", seconds: rest.to };
  if (e.sets < REVIEW_SETS && !f.hard && underGoal(f.key))
    return { kind: "sets", sets: e.sets + 1 };
  return known ? swapFor(known, routines, body, allowed) : null;
}

type Allowed = (next: CatalogExercise) => boolean;

function harderStep(key: string, list: RoutineExercise[], allowed: Allowed): Offer | null {
  const to = ladder(key).harder;
  const next = to ? byId(to) : undefined;
  if (!next || !allowed(next)) return null;
  const had = list.find((each) => keyOf(each) === next.id);
  if (had && (had.program || had.sets >= MOST_SETS)) return null;
  return { kind: "harder", to: next.id };
}

/** Weight, reps or seconds. */
function kindOf(exercise: CatalogExercise): string {
  const { timed, stepKg } = routineExercise(exercise);
  if (timed) return "seconds";
  return stepKg > 0 ? "weight" : "reps";
}

function swapFor(
  exercise: CatalogExercise,
  routines: Routine[],
  body: Body,
  allowed: Allowed,
): Offer | null {
  const used = new Set(routines.flatMap(exercisesOf).map(keyOf));
  const other = similar(exercise.id, body).find(
    (each) =>
      each.pattern === exercise.pattern &&
      kindOf(each) === kindOf(exercise) &&
      !used.has(each.id) &&
      allowed(each),
  );
  return other ? { kind: "swap", to: other.id } : null;
}

// ---- The change and its Undo

/** The value from before, unless it was edited since the change. */
const restored = <T>(now: T, before: T, made: T): T => (now === made ? before : now);

const replace = (
  list: RoutineExercise[],
  old: RoutineExercise,
  by: RoutineExercise,
): RoutineExercise[] => list.map((each) => (each === old ? by : each));

type Edit = {
  made: RoutineExercise[];
  back(now: RoutineExercise[]): RoutineExercise[];
};

export function change(r: Routine, key: string, o: Offer): Done {
  const unchanged: Done = { routine: r, undo: (now) => now };
  if (r.sport !== "lift") return unchanged;
  const e = find(r.exercises, key);
  if (!e) return unchanged;
  const edit = editFor(r.exercises, e, o);
  if (!edit) return unchanged;
  return {
    routine: { ...r, exercises: edit.made },
    undo: (now) => (now.sport === "lift" ? { ...now, exercises: edit.back(now.exercises) } : now),
  };
}

function editFor(list: RoutineExercise[], e: RoutineExercise, o: Offer): Edit | null {
  switch (o.kind) {
    case "rest":
      return editField(list, e, "restSeconds", o.seconds);
    case "sets":
      return editField(list, e, "sets", o.sets);
    case "swap":
      return swap(list, e, o.to);
    case "harder":
      return moveSet(list, e, o.to);
  }
}

function editField(
  list: RoutineExercise[],
  e: RoutineExercise,
  field: "restSeconds" | "sets",
  value: number,
): Edit {
  return {
    made: replace(list, e, { ...e, [field]: value }),
    back: (now) => {
      const at = find(now, keyOf(e));
      if (!at) return now;
      return replace(now, at, { ...at, [field]: restored(at[field], e[field], value) });
    },
  };
}

/** The new exercise keeps the sets, range, rest, superset and place. Its weight step is its own. */
function swap(list: RoutineExercise[], e: RoutineExercise, to: string): Edit | null {
  const next = byId(to);
  if (!next || list.some((each) => keyOf(each) === to)) return null;
  const kept = ({ sets, repsMin, repsMax, restSeconds, supersetGroup }: RoutineExercise) => ({
    ...{ sets, repsMin, repsMax, restSeconds, supersetGroup },
  });
  return {
    made: replace(list, e, { ...routineExercise(next), ...kept(e) }),
    back: (now) => {
      const at = find(now, to);
      if (!at) return now;
      // The person put the old one back already
      if (find(now, keyOf(e))) return removeExercise(now, now.indexOf(at));
      return replace(now, at, { ...e, ...kept(at) });
    },
  };
}

/** One set goes to the harder step, which starts before the exercise or before its superset. */
function moveSet(list: RoutineExercise[], e: RoutineExercise, to: string): Edit | null {
  const next = byId(to);
  if (!next || list.some((each) => keyOf(each) === to && each.program)) return null;
  const had = find(list, to);
  const harder = had ? { ...had, sets: had.sets + 1 } : { ...routineExercise(next), sets: 1 };
  const less = { ...e, sets: e.sets - 1 };

  let made = replace(list, e, less);
  if (had) made = replace(made, had, harder);
  else {
    const start = list.findIndex(
      (each) => each === e || (e.supersetGroup !== null && each.supersetGroup === e.supersetGroup),
    );
    made = [...made.slice(0, start), harder, ...made.slice(start)];
  }
  if (less.sets < 1) made = removeExercise(made, made.indexOf(less));

  return {
    made,
    back: (now) => {
      let back = now;
      const own = find(back, keyOf(e));
      if (less.sets < 1) {
        if (!own) back = putBack(back, list, e);
      } else if (own) {
        back = replace(back, own, { ...own, sets: restored(own.sets, e.sets, less.sets) });
      }
      const step = find(back, to);
      if (!step) return back;
      if (had)
        return replace(back, step, {
          ...step,
          sets: restored(step.sets, had.sets, harder.sets),
        });
      // An added exercise that was edited is the person's own now
      const isUntouched = JSON.stringify(step) === JSON.stringify(harder);
      return isUntouched ? removeExercise(back, back.indexOf(step)) : back;
    },
  };
}

/**
 * Puts an exercise that the change removed back into the list: beside its partner in the superset
 * when that one is still alone, and else after the exercise that was before it.
 */
function putBack(
  now: RoutineExercise[],
  before: RoutineExercise[],
  e: RoutineExercise,
): RoutineExercise[] {
  const list = onlyPairs(now);
  const from = before.indexOf(e);
  const placeIn = (each: RoutineExercise) =>
    list.findIndex((other) => keyOf(other) === keyOf(each));

  const pairAt = before.findIndex(
    (each) => each !== e && e.supersetGroup !== null && each.supersetGroup === e.supersetGroup,
  );
  const pair = before[pairAt];
  const partner = pair && list[placeIn(pair)];
  if (pair && partner && partner.supersetGroup === null) {
    const isTaken = list.some((each) => each.supersetGroup === e.supersetGroup);
    const group = isTaken
      ? Math.max(0, ...list.map((each) => each.supersetGroup ?? 0)) + 1
      : e.supersetGroup;
    const joined = replace(list, partner, { ...partner, supersetGroup: group });
    const at = list.indexOf(partner) + (pairAt < from ? 1 : 0);
    return [...joined.slice(0, at), { ...e, supersetGroup: group }, ...joined.slice(at)];
  }

  const prior = before.slice(0, from).findLast((each) => placeIn(each) >= 0);
  const later = before.slice(from + 1).find((each) => placeIn(each) >= 0);
  let at = prior ? placeIn(prior) + 1 : later ? placeIn(later) : list.length;
  // Never between the two of a superset
  while (
    list[at - 1]?.supersetGroup != null &&
    list[at - 1]?.supersetGroup === list[at]?.supersetGroup
  )
    at++;
  return [...list.slice(0, at), { ...e, supersetGroup: null }, ...list.slice(at)];
}
