import { byId } from "../catalog/types";
import type { PlanDraft } from "../core/planFile";
import { routineExercise } from "../core/routineTypes";
import type { ProgramLift, Routine, RoutineExercise } from "../core/routineTypes";
import { withoutRoutine } from "../core/week";
import type { Plan, TodayChoice } from "../core/week";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import { startChange } from "./programStart";
import type { PlanServices, ReadyPlan } from "./planTypes";
import type { Change, Kind, LocalStore } from "./store/storeTypes";
import { isWorkout } from "./workoutRow";

type Key = { kind: Kind; id: string };
/** A row as we read it. `copy` keeps the text of one that can't be read. */
type Found = { value: unknown; change: number; copy: Change[] };

const PLAN: Key = { kind: "plan", id: "current" };
const CHOICE: Key = { kind: "setting", id: "choice-today" };

const REST_SECONDS: Record<ProgramLift["kind"], number> = { t1: 180, t2: 150, t3: 90, w531: 180 };

/** The days for one routine a week up to seven, where 0 is Sunday. */
const USUAL_DAYS = [
  [1],
  [1, 4],
  [1, 3, 5],
  [1, 2, 4, 5],
  [1, 2, 3, 4, 5],
  [1, 2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5, 6, 0],
];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const isDay = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

function isPlan(value: unknown): value is Plan {
  const plan = value as Plan | null;
  return (
    isDay(plan?.start) &&
    Array.isArray(plan?.order) &&
    plan.order.every((id) => typeof id === "string") &&
    WEEK.length >= plan.daysPerWeek &&
    plan.daysPerWeek >= 1 &&
    (plan.mode === "in-order" || plan.mode === "fixed") &&
    typeof plan.weekday === "object" &&
    plan.weekday !== null &&
    Object.values(plan.weekday).every((day) => WEEK.includes(day))
  );
}

function isChoice(value: unknown): value is TodayChoice {
  const choice = value as TodayChoice | null;
  return isDay(choice?.date) && typeof choice?.routineId === "string";
}

/** Gives a day to each routine without one, a free day while there is one. */
function withDays(plan: Plan): Plan {
  if (plan.mode !== "fixed") return plan;
  const ids = [...new Set(plan.order)];
  const weekday = { ...plan.weekday };
  const days = [...(USUAL_DAYS[ids.length - 1] ?? []), ...WEEK];
  const timesUsed = (day: number) => ids.filter((id) => weekday[id] === day).length;
  for (const id of ids) {
    weekday[id] ??= days.reduce((best, day) => (timesUsed(day) < timesUsed(best) ? day : best));
  }
  return { ...plan, weekday };
}

/** Whether `whole` has all of `part`, in that order. */
function isPartOf(part: string[], whole: string[]): boolean {
  let next = 0;
  return part.every((one) => (next = whole.indexOf(one, next) + 1) > 0);
}

/** `now` with a deleted routine back in the places that it had in `old`. */
function withRoutine(now: Plan, old: Plan, id: string, full: string[]): Plan {
  if (now.order.includes(id)) return now;
  // Unless the plan was put in another order, the order from before all removals tells the place
  const isKnown = isPartOf(now.order, full);
  const order = isKnown
    ? full.filter((one) => one === id || now.order.includes(one))
    : [...now.order];
  old.order.forEach((one, i) => {
    if (isKnown) return;
    if (one !== id) return;
    const isThere = (each: string) => order.includes(each);
    const before = old.order.slice(0, i).findLast(isThere);
    const after = old.order.slice(i).find(isThere);
    const last = after === undefined ? order.length : order.indexOf(after);
    order.splice(before === undefined ? last : order.lastIndexOf(before) + 1, 0, id);
  });
  const day = old.weekday[id];
  return withDays({
    ...now,
    order,
    weekday: day === undefined ? now.weekday : { ...now.weekday, [id]: day },
  });
}

/**
 * False when a row changed since we read it. A write that throws may still be saved. The first
 * change needs its `ifChange`.
 */
export async function written(store: LocalStore, changes: Change[]): Promise<boolean> {
  const first = changes[0];
  if (!first) return true;
  try {
    return await store.write(changes);
  } catch (error) {
    // All are saved or none, so one tells
    const row = await store.row(first.kind, first.id);
    const isSaved = row?.change === (first.ifChange ?? 0) + 1 && isSame(row.value, first.value);
    if (isSaved) return true;
    throw error;
  }
}

/**
 * One object for each plan that was put to use, so that an undo of a removal knows whether the plan
 * is still the one it took the routine out of. The plan from before the start of the app has none.
 */
const plansInUse = new WeakMap<LocalStore, { order?: string[] } | undefined>();

/** What the removal of a routine changes in the plan. `back` is for its undo. */
export async function planWithout(
  store: LocalStore,
  id: string,
): Promise<{ changes: Change[]; back: () => Promise<Change[]> }> {
  const row = await store.row(PLAN.kind, PLAN.id);
  const old = row?.value;
  if (!row || !isPlan(old) || !old.order.includes(id)) {
    return { changes: [], back: async () => [] };
  }
  const inUse = plansInUse.get(store) ?? {};
  plansInUse.set(store, inUse);
  const full = inUse.order && isPartOf(old.order, inUse.order) ? inUse.order : old.order;
  inUse.order = full;
  return {
    changes: [{ ...PLAN, value: withoutRoutine(old, id), ifChange: row.change }],
    back: async () => {
      const now = await store.row(PLAN.kind, PLAN.id);
      if (!now || !isPlan(now.value) || plansInUse.get(store) !== inUse) return [];
      if (now.value.start !== old.start) return [];
      const value = withRoutine(now.value, old, id, full);
      return value === now.value ? [] : [{ ...PLAN, value, ifChange: now.change }];
    },
  };
}

function toExercise({ id, program, ...reps }: ReadyPlan["routines"][number]["exercises"][number]) {
  const found = byId(id);
  if (!found) throw new Error(`The catalog has no ${id}`);
  const exercise: RoutineExercise = { ...routineExercise(found), ...reps, program };
  return program ? { ...exercise, restSeconds: REST_SECONDS[program.kind] } : exercise;
}

/** `name`, or with " 2", " 3" and so on when a routine outside `own` is in a folder with it. */
async function freeFolder(store: LocalStore, name: string, own: string[] = []): Promise<string> {
  const routines = await store.list<Routine | null>("routine");
  const others = routines.filter((routine) => !routine || !own.includes(routine.id));
  const taken = new Set(others.map((routine) => routine?.folder));
  let free = name;
  for (let number = 2; taken.has(free); number++) free = `${name} ${number}`;
  return free;
}

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

const listenersOf = new WeakMap<LocalStore, Set<() => void>>();

/** What `putIn` writes. `change` is the one of the row that a routine goes into, 0 without a row. */
type Bring = {
  plan: Plan | null;
  added: { value: Routine; change: number }[];
  /** The starts of the program lifts. */
  starts?: Change[];
};
type Undo = { undo(): Promise<boolean> };

export function livePlan(store: LocalStore, newId = newUuid): PlanServices {
  const listeners = listenersOf.get(store) ?? new Set<() => void>();
  listenersOf.set(store, listeners);
  const changed = () => listeners.forEach((listener) => listener());
  /** The undo of each file that was brought in, by the ids of its routines. */
  const brought = new Map<string, Undo>();
  /** The id of each copy for another day, so that a second tap makes no second copy. */
  const copyIds = new Map<string, string>();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
    lastWrites.set(
      store,
      run.catch(() => {}),
    );
    return run;
  }

  async function find({ kind, id }: Key): Promise<Found> {
    const row = await store.row(kind, id);
    if (row) return { value: row.value, change: row.change, copy: [] };
    const old = (await store.unreadable()).find(
      (each) => each.kind === kind && each.id === id && !each.link,
    );
    if (!old) return { value: null, change: 0, copy: [] };
    const copy = {
      kind: "snapshot" as const,
      id: `unreadable-${kind}-${id}-${old.change}`,
      value: old,
    };
    return { value: null, change: old.change, copy: [copy] };
  }

  /** Makes the changes again when one of the rows has changed since they were made. */
  async function writeFitting(make: () => Promise<Change[]>): Promise<void> {
    while (!(await written(store, await make())));
  }

  /** The value from before, unless the row was changed later. */
  async function backTo(key: Key, { value, change }: Found): Promise<Change[]> {
    const now = await store.row(key.kind, key.id);
    return now?.change === change + 1 ? [{ ...key, value, ifChange: now.change }] : [];
  }

  /**
   * `used` and `added` are what `use` wrote. They count as unchanged when they are the same again,
   * such as after an undo of a removal or of a newer plan. `used` is null when only routines came.
   */
  async function takeBack(
    used: Plan | null,
    added: Routine[],
    old: Found,
    choice: Found | null,
  ): Promise<Change[]> {
    const now = await store.row(PLAN.kind, PLAN.id);
    const isBack = now !== null && used !== null && isSame(now.value, used);
    const kept = !isBack && isPlan(now?.value) ? now.value.order : [];
    const rows = await Promise.all(
      added.map(async (value) => ({
        value,
        row: await store.row("routine", value.id),
        draft: await store.row("draft", value.id),
      })),
    );
    return [
      ...(isBack ? [{ ...PLAN, value: old.value, ifChange: now.change }] : []),
      ...(isBack && choice ? await backTo(CHOICE, choice) : []),
      ...rows.flatMap(({ value, row, draft }): Change[] => {
        if (!row || !isSame(row.value, value) || kept.includes(row.id)) return [];
        const gone: Change[] = [{ kind: "routine", id: row.id, value: null, ifChange: row.change }];
        // Without its routine it would be one that nobody made
        if (draft && !draft.deleted) {
          gone.push({ kind: "draft", id: row.id, value: null, ifChange: draft.change });
        }
        return gone;
      }),
    ];
  }

  /** Writes the routines, and the plan if there is one, together. */
  async function putIn({ plan, added, starts = [] }: Bring, old: Found): Promise<Undo | null> {
    const oldInUse = plansInUse.get(store);
    // It would hide the first workout of the new plan
    const found = plan && (await find(CHOICE));
    const choice = found && found.value !== null ? found : null;
    const isWritten = await written(store, [
      ...(plan ? [{ ...PLAN, value: plan, ifChange: old.change }] : []),
      ...added.map(({ value, change }): Change => ({
        kind: "routine",
        id: value.id,
        value,
        ifChange: change,
      })),
      ...(choice ? [{ ...CHOICE, value: null, ifChange: choice.change }] : []),
      ...(plan ? old.copy : []),
      ...starts,
    ]);
    if (!isWritten) return null;
    if (plan) plansInUse.set(store, {});
    const values = added.map(({ value }) => value);
    const undo = async () => {
      let isBack = false;
      await writeFitting(async () => {
        const changes = await takeBack(plan, values, old, choice);
        isBack = changes.some(({ kind }) => kind === PLAN.kind);
        return changes;
      });
      if (isBack) plansInUse.set(store, oldInUse);
      return !plan || isBack || isSame(await store.get(PLAN.kind, PLAN.id), old.value);
    };
    return {
      undo: async () => {
        const isBack = await inTurn(undo);
        changed();
        return isBack;
      },
    };
  }

  /**
   * The routines and the plan of a file. `Plan` has one day for each routine, so a routine with
   * two days gets a copy for the second one.
   */
  function fromFile(given: Routine[], draft: PlanDraft | null, today: string) {
    const routines = [...given];
    if (!draft?.sessions.length) return { routines, plan: null };
    const { mode, sessions } = draft;
    const order: string[] = [];
    const weekday: Plan["weekday"] = {};
    const seen = new Set<string>();
    for (const { routineId, weekday: day } of sessions) {
      let id = routineId;
      if (mode === "fixed") {
        if (day !== null && seen.has(`${id} ${day}`)) continue;
        seen.add(`${id} ${day}`);
        const routine = given.find((one) => one.id === id);
        if (routine && order.includes(id)) {
          const place = `${id} ${order.length}`;
          id = copyIds.get(place) ?? newId();
          copyIds.set(place, id);
          routines.push({ ...routine, id });
        }
        if (day !== null) weekday[id] = day;
      }
      order.push(id);
    }
    const daysPerWeek = draft.daysPerWeek ?? Math.min(order.length, WEEK.length);
    return { routines, plan: withDays({ start: today, order, daysPerWeek, mode, weekday }) };
  }

  return {
    read: async () => {
      const plan = await store.get<unknown>(PLAN.kind, PLAN.id);
      if (plan === null || isPlan(plan)) return plan;
      addLog("[Lifting] Could not read the plan", "ERROR");
      return null;
    },
    write: async (plan) => {
      // As it is now, because the caller may go on changing it
      const value = withDays(structuredClone(plan));
      await inTurn(() =>
        writeFitting(async () => {
          const { change, copy } = await find(PLAN);
          return [{ ...PLAN, value, ifChange: change }, ...copy];
        }),
      );
      changed();
    },
    use: async (ready, today, bestFiveKg) => {
      const { name, mode, daysPerWeek, routines } = structuredClone(ready);
      const lifts = routines.map((routine) => ({
        name: routine.name,
        sport: "lift" as const,
        exercises: routine.exercises.map(toExercise),
      }));
      const used = await inTurn(async () => {
        for (;;) {
          const old = await find(PLAN);
          const folder = await freeFolder(store, name);
          const added = lifts.map((lift) => ({
            value: { id: newId(), folder, ...lift },
            change: 0,
          }));
          const order = added.map(({ value }) => value.id);
          const plan = withDays({ start: today, order, daysPerWeek, mode, weekday: {} });
          const starts = added.flatMap(({ value }) =>
            value.exercises.flatMap(({ catalogId, program }) =>
              bestFiveKg && catalogId && program
                ? [startChange(value.id, catalogId, program, bestFiveKg[catalogId] ?? 0)]
                : [],
            ),
          );
          const done = await putIn({ plan, added, starts }, old);
          if (done) return done;
        }
      });
      changed();
      return used;
    },
    bringIn: async (given, draft, today) => {
      const { routines, plan } = fromFile(structuredClone(given), draft, today);
      const ids = routines.map(({ id }) => id);
      const file = ids.join(" ");
      const used = await inTurn(async () => {
        for (;;) {
          const old = await find(PLAN);
          const rows = await Promise.all(ids.map((id) => store.row("routine", id)));
          const folder = plan && draft ? await freeFolder(store, draft.name, ids) : null;
          // One that is there stays as it is, because the person may have changed it
          const added = routines.flatMap((routine, i) => {
            const row = rows[i];
            if (row && !row.deleted) return [];
            const value = { ...routine, folder: draft?.keepsFolders ? routine.folder : folder };
            return [{ value, change: row?.change ?? 0 }];
          });
          const last = brought.get(file);
          // The second of two taps
          if (last && added.length === 0 && (!plan || isSame(old.value, plan))) return last;
          const done = await putIn({ plan, added }, old);
          if (!done) continue;
          brought.set(file, done);
          return done;
        }
      });
      changed();
      return used;
    },
    choice: async (today) => {
      const choice = await store.get<unknown>(CHOICE.kind, CHOICE.id);
      return isChoice(choice) && choice.date === today ? choice : null;
    },
    chooseToday: async (choice) => {
      const value = structuredClone(choice);
      return inTurn(async () => {
        for (;;) {
          const old = await find(CHOICE);
          if (value === null && old.value === null && old.copy.length === 0) {
            return { undo: async () => {} };
          }
          const change: Change = { ...CHOICE, value, ifChange: old.change };
          if (!(await written(store, [change, ...old.copy]))) continue;
          changed();
          const undo = async () => {
            await inTurn(() => writeFitting(() => backTo(CHOICE, old)));
            changed();
          };
          return { undo };
        }
      });
    },
    done: async (since) =>
      (await store.workoutsSince(since))
        .filter(isWorkout)
        .map(({ routineId, date }) => ({ routineId, date })),
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
