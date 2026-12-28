import { isHelp } from "../core/assisted";
import { capped, mayGoUpTired, wasHeld } from "../core/capped";
import { dayPlan, stateToday } from "../core/dayPlan";
import { explain } from "../core/explain";
import {
  heldAgain,
  isWarmupOrDropSetType,
  pastSets,
  sameSets,
  signal,
  waiting,
  wasTooHard,
} from "../core/history";
import { liftDays } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import { addExercise, removeExercise, removeSet, restLeft, stopRest } from "../core/running";
import type { LiveExercise, LiveSession } from "../core/running";
import { baseTarget, fullTarget, nextTarget, timedTarget } from "../core/targets";
import type { BaseTarget, Hold } from "../core/targets";
import type { Change, DayItem, LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { written } from "./livePlan";
import { restAlarm } from "./restAlarm";
import type { RestAlarm } from "./restAlarm";
import type { Change as RowChange, LocalStore } from "./store/storeTypes";
import { hasTargets, isRepeat, isWorkout } from "./workoutRow";
import type { AddResult, DayView, Running, WorkoutServices } from "./workoutTypes";

/** What the next target starts from, and what waits in place of it. */
type Start = { base: BaseTarget; hold: Hold | null };

const keyOf = ({ catalogId, ownId }: RoutineExercise): string => catalogId ?? ownId ?? "";

/** How long a write that failed waits for its second try, in milliseconds. */
const RETRY_AFTER = 5000;

const RUNNING = { kind: "running", id: "current" } as const;

/** The value of the row and its `change`, as this service last read or wrote them. */
type Saved = { value: Running; change: number };

/** The last start, change or discard of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

export function liveWorkout(
  store: LocalStore,
  body: BodyServices,
  alarm: RestAlarm = restAlarm(),
): WorkoutServices {
  let current: Running | null = null;
  let inRow: Saved | null = null;
  const listeners = new Set<{ tell: () => void }>();

  /** One after another, so two quick taps on Start make one workout. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
    lastWrites.set(
      store,
      run.catch(() => {}),
    );
    return run;
  }

  /** Gives the new `change`. `null` deletes. An old row that can't be read is copied first. */
  async function writeRunning(value: Running | null): Promise<number> {
    const { change, changes } = await replacing(store, value);
    if (!(await written(store, changes))) throw new Error("The running workout has changed");
    return change + 1;
  }

  /** A screen that fails doesn't stop the write. */
  function tellAll(): void {
    for (const { tell } of [...listeners]) {
      try {
        tell();
      } catch (error) {
        addLog(`[Lifting] Could not show the running workout: ${error}`, "ERROR");
      }
    }
  }

  /** What the row has becomes the running workout. A rest that is over is gone. */
  async function takeSaved(): Promise<void> {
    const before = current;
    const row = await savedRunning(store);
    const session = row?.value.session;
    const goesOn = session && restLeft(session, new Date().toISOString()) > 0;
    inRow = row;
    current = row && (goesOn ? row.value : { ...row.value, session: stopRest(row.value.session) });
    const rest = current?.session.rest;
    if (rest || before?.session.rest) void alarm.set(rest?.endsAt ?? null);
    if (current !== before) tellAll();
  }

  /** Writes the newest value. A change that was saved with a later one finds nothing to do. */
  async function save(): Promise<void> {
    const value = current;
    if (!value || value === inRow?.value) return;
    const change = inRow?.change ?? 0;
    if (await written(store, [{ ...RUNNING, value, ifChange: change }])) {
      inRow = { value, change: change + 1 };
      return;
    }
    const row = await store.row(RUNNING.kind, RUNNING.id);
    const isOther = isRunning(row?.value) && row.value.session.id !== value.session.id;
    if (row?.deleted || isOther) {
      addLog("[Lifting] The running workout has ended somewhere else", "WARNING");
      await takeSaved();
      return;
    }
    inRow = { value, change: await writeRunning(value) };
  }

  /** False when it failed. The value stays in memory, and the next change writes it too. */
  async function trySave(): Promise<boolean> {
    try {
      await inTurn(save);
      return true;
    } catch (error) {
      addLog(`[Lifting] Could not save the running workout: ${error}`, "ERROR");
      return false;
    }
  }

  /** One that can't be read is left out and logged, and doesn't hide the others. */
  async function finished(): Promise<WorkoutRecord[]> {
    return (await store.list<unknown>("workout")).filter((value): value is WorkoutRecord => {
      if (isWorkout(value) && hasTargets(value)) return true;
      addLog(`[Lifting] Could not read workout ${(value as { id?: unknown } | null)?.id}`, "ERROR");
      return false;
    });
  }

  async function repeatOf(key: string): Promise<Hold | null> {
    const value = await store.get<unknown>("hold", key);
    if (value === null || isRepeat(value)) return value;
    addLog(`[Lifting] Could not read hold ${key}`, "ERROR");
    return null;
  }

  /** `old` is the exercise that it takes the place of, or `null` when it comes at the end. */
  async function bringIn(
    given: RoutineExercise,
    today: string,
    isAsPlanned: boolean,
    old: string | null,
  ): Promise<AddResult> {
    // As it is now, because the caller may go on changing it
    const to = structuredClone(given);
    const key = keyOf(to);
    for (;;) {
      const before = current;
      if (!before) throw new Error("No workout is running");
      const { exercises } = before.session;
      const from = exercises.find((e) => e.entryId === old) ?? exercises.find((e) => e.key === old);
      if (exercises.some((e) => e.key === key)) {
        // The second of two quick taps finds it there too
        if (from && from.key !== key) {
          await services.change((r) => ({ ...r, session: withoutOpen(r.session, from) }));
        }
        return { state: "added" };
      }
      if (old !== null && !from) throw new Error(`No exercise ${old} in the running workout`);

      const open = from?.sets.filter((set) => set.completedAt === null && !set.warmup).length;
      const e: RoutineExercise = {
        ...to,
        sets: open || to.sets,
        supersetGroup: from?.supersetGroup ?? null,
      };
      const routine: Routine = { ...liftOf(before.day.routine), exercises: [e] };
      const bodyBefore = await body.read(today);
      const one = await services.prepare(routine, today, isAsPlanned ? [key] : []);
      const all = await finished();
      const bodyNow = await body.read(today);
      // A tick, a pain or another exercise can have come in between, so all of it is asked again
      if (current !== before || JSON.stringify(bodyNow) !== JSON.stringify(bodyBefore)) continue;

      const item = one.items[0];
      const target = one.targets[key];
      if (!item || !target) throw new Error(`No plan for ${key}`);
      if (item.kind === "out") return { state: "left-out", item };

      const live = toLive(e, target, lastDone(all, key));
      const state = stateToday(e, bodyNow, today);
      await services.change((r) => {
        const place = from ? r.session.exercises.indexOf(from) + 1 : undefined;
        const longer = addExercise(r.session, live, place);
        return {
          ...r,
          session: from ? withoutOpen(longer, from) : longer,
          asPlanned: [...r.asPlanned.filter((k) => k !== key), ...(isAsPlanned ? [key] : [])],
          day: withOne(r.day, one, key),
          states: { ...r.states, [key]: state },
          // One that was left out at the start keeps the number of its routine
          planned: { [key]: e.sets, ...r.planned },
        };
      });
      return { state: "added" };
    }
  }

  const services: WorkoutServices = {
    prepare: async (routine, today, asPlanned) => {
      if (routine.sport !== "lift") throw new Error("prepare is for lifts and not for a swim");
      const [all, bodyNow, repeats] = await Promise.all([
        finished(),
        body.read(today),
        Promise.all(routine.exercises.map((e) => repeatOf(keyOf(e)))),
      ]);

      const full: Record<string, TargetSet[]> = {};
      const starts = routine.exercises.map((e, index) => {
        const start = startOf(e, all, routine.id, today, repeats[index] ?? null);
        full[keyOf(e)] = fullTarget(start.base, start.hold);
        return start;
      });
      const mayGoUp = routine.exercises
        .filter((e) => mayGoUpTired(liftDays(all, keyOf(e)), e, today))
        .map(keyOf);
      const plan = dayPlan(routine, bodyNow, today, full, asPlanned, mayGoUp);

      const targets: Record<string, TargetView> = {};
      const items: DayItem[] = [];
      const changes: Change[] = [];
      routine.exercises.forEach((e, index) => {
        const key = keyOf(e);
        const item = plan.items[index];
        const start = starts[index];
        if (!item || !start) throw new Error(`No plan for ${key}`);
        const history = liftDays(all, key);
        const target = targetOf(e, item, start, history, today, asPlanned.includes(key));
        const shown = asShown(item, target);
        const kind = changeOf(item, target);
        targets[key] = target;
        items.push(shown);
        if (kind) {
          const why = kind === "out" ? item.why : target.why;
          changes.push({ key, name: e.name, kind, why });
        }
      });
      return { routine, items, changes, targets };
    },
    start: (r, today, asPlannedKeys) => {
      // As they are now, because the caller may go on changing them
      const [routine, asPlanned] = structuredClone([r, asPlannedKeys] as const);
      return inTurn(async () => {
        // The one in the row is from before the app was stopped
        if (!current) await takeSaved();
        if (current) return { state: "running", name: current.session.name };

        const day = await services.prepare(routine, today, asPlanned);
        // `prepare` has thrown for a swim
        if (routine.sport !== "lift") throw new Error("start is for lifts and not for a swim");
        const { exercises } = routine;
        const isAllOut = day.items.every(({ kind }) => kind === "out");
        // An empty workout has nothing that could be left out
        if (exercises.length > 0 && isAllOut) return { state: "left-out", items: day.items };

        const [all, bodyNow, saved] = await Promise.all([
          finished(),
          body.read(today),
          store.get<Routine>("routine", routine.id),
        ]);
        const savedExercises = saved?.sport === "lift" ? saved.exercises : [];
        const running: Running = {
          session: sessionOf(day, exercises, all),
          routineId: saved ? routine.id : null,
          sport: routine.sport,
          asPlanned,
          day,
          states: Object.fromEntries(
            exercises.map((e) => [keyOf(e), stateToday(e, bodyNow, today)]),
          ),
          planned: Object.fromEntries(
            [...exercises, ...savedExercises].map((e) => [keyOf(e), e.sets]),
          ),
          hurt: [],
        };
        inRow = { value: running, change: await writeRunning(running) };
        current = running;
        tellAll();
        return { state: "started" };
      });
    },
    running: () => current,
    discard: () =>
      inTurn(async () => {
        await writeRunning(null);
        current = null;
        inRow = null;
        // Not awaited, because it can wait for an answer about the permission
        void alarm.set(null);
        tellAll();
      }),
    change: async (f) => {
      if (!current) return;
      const before = current;
      current = f(before);
      // In the queue before anyone hears of it, so a discard comes after it
      const saving = trySave();
      const endsAt = current.session.rest?.endsAt ?? null;
      const was = before.session.rest?.endsAt ?? null;
      // A rest that is over keeps its notification, which can come a moment late
      const isOver = endsAt === null && was !== null && Date.parse(was) <= Date.now();
      if (endsAt !== was && !isOver) void alarm.set(endsAt);
      if (current !== before) tellAll();
      // The next change can be minutes away
      if (!(await saving)) setTimeout(() => void trySave(), RETRY_AFTER);
    },
    swap: (key, to, today, asPlanned) => bringIn(to, today, asPlanned, key),
    add: (e, today, asPlanned) => bringIn(e, today, asPlanned, null),
    onChange: (tell) => {
      const listener = { tell };
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    resume: async () => {
      try {
        return await inTurn(async () => {
          if (!current) await takeSaved();
          return current ? "resumed" : "none";
        });
      } catch (error) {
        addLog(`[Lifting] Could not bring back the running workout: ${error}`, "ERROR");
        return "none";
      }
    },
  };
  return services;
}

/** Whether a row has what a running workout needs to go on. */
function isRunning(value: unknown): value is Running {
  const running = value as Running | null;
  return (
    typeof running?.session?.id === "string" &&
    typeof running.session.name === "string" &&
    Array.isArray(running.session.exercises)
  );
}

/** Also a workout that was deleted afterwards, and one that can't be read. */
async function isFinished(store: LocalStore, sessionId: string): Promise<boolean> {
  if (await store.row("workout", sessionId)) return true;
  const lost = await store.unreadable(["workout"]);
  return lost.some(({ id, link }) => id === sessionId && !link);
}

/** `null` for a workout that is finished. Its row is deleted then. */
async function savedRunning(store: LocalStore): Promise<Saved | null> {
  const row = await store.row(RUNNING.kind, RUNNING.id);
  if (!row || !isRunning(row.value)) return null;
  const { value, change } = row;
  if (!(await isFinished(store, value.session.id))) return { value, change };
  try {
    await store.write([{ ...RUNNING, value: null, ifChange: change }]);
  } catch (error) {
    // The next start of the app finds it finished again
    addLog(`[Lifting] Could not delete the row of a finished workout: ${error}`, "ERROR");
  }
  return null;
}

/** What writes the row `running`, with a copy of an old one that can't be read. */
async function replacing(
  store: LocalStore,
  value: Running | null,
): Promise<{ change: number; changes: RowChange[] }> {
  const row = await store.row(RUNNING.kind, RUNNING.id);
  const lost = row
    ? !row.deleted && !isRunning(row.value) && row
    : (await store.unreadable([RUNNING.kind])).find(
        ({ kind, id, link }) => kind === RUNNING.kind && id === RUNNING.id && !link,
      );
  const change = row?.change ?? (lost ? lost.change : 0);
  const changes: RowChange[] = [{ ...RUNNING, value, ifChange: change }];
  if (lost) {
    changes.push({ kind: "snapshot", id: `unreadable-running-current-${change}`, value: lost });
  }
  return { change, changes };
}

/** Without what is left out today. The partner of one that is out is in no superset then. */
function sessionOf(
  { routine, items, targets }: DayView,
  exercises: RoutineExercise[],
  all: WorkoutRecord[],
): LiveSession {
  const live = exercises.map((e) => {
    const target = targets[keyOf(e)];
    if (!target) throw new Error(`No target for ${keyOf(e)}`);
    return toLive(e, target, lastDone(all, keyOf(e)));
  });
  const session: LiveSession = {
    id: newUuid(),
    name: routine.name,
    startedAt: new Date().toISOString(),
    exercises: live,
    rest: null,
  };
  const out = live.filter((_, index) => items[index]?.kind === "out");
  return out.reduce((rest, { entryId }) => removeExercise(rest, entryId), session);
}

/** Only the ticked sets of this exercise stay. Without one, the whole exercise goes. */
function withoutOpen(s: LiveSession, { entryId, sets }: LiveExercise): LiveSession {
  const open = sets.filter((set) => set.completedAt === null);
  if (open.length === sets.length) return removeExercise(s, entryId);
  return open.reduce((rest, { id }) => removeSet(rest, id), s);
}

function liftOf(routine: Routine): Extract<Routine, { sport: "lift" }> {
  if (routine.sport !== "lift") throw new Error("Only a workout of lifts gets another exercise");
  return routine;
}

/** The day with this exercise from `one`, in its old place or at the end. */
function withOne(day: DayView, one: DayView, key: string): DayView {
  const routine = liftOf(day.routine);
  const isThere = routine.exercises.some((e) => keyOf(e) === key);
  const put = <T>(list: T[], added: T[], keyIn: (each: T) => string): T[] =>
    isThere
      ? list.map((each) => (keyIn(each) === key ? (added[0] ?? each) : each))
      : [...list, ...added];
  return {
    routine: {
      ...routine,
      exercises: put(routine.exercises, liftOf(one.routine).exercises, keyOf),
    },
    items: put(day.items, one.items, (item) => item.key),
    changes: [...day.changes.filter((change) => change.key !== key), ...one.changes],
    targets: { ...day.targets, ...one.targets },
  };
}

/** What was really done the last time, also on a lighter day. Without warm-ups. */
function lastDone(all: WorkoutRecord[], key: string): LoggedSet[] {
  const day = liftDays(all, key).findLast(({ sets }) => sets.length > 0);
  return (day?.sets ?? []).map(({ kg, reps, seconds, warmup }) => ({ kg, reps, seconds, warmup }));
}

/** An exercise as it starts, with new ids and every set open. */
export function toLive(e: RoutineExercise, target: TargetView, last: LoggedSet[]): LiveExercise {
  return {
    entryId: newUuid(),
    key: keyOf(e),
    name: e.name,
    supersetGroup: e.supersetGroup,
    timed: e.timed,
    stepKg: e.stepKg,
    last,
    sets: target.sets.map(({ kg, reps, seconds }) => ({
      id: newUuid(),
      kg,
      reps,
      seconds,
      warmup: false,
      meters: null,
      setType: null,
      restSeconds: e.restSeconds,
      rir: null,
      rpe: null,
      startedAt: null,
      completedAt: null,
    })),
  };
}

/** What the next target starts from. `repeat` is the row `hold`, the sets that the person chose. */
function startOf(
  e: RoutineExercise,
  all: WorkoutRecord[],
  routineId: string,
  today: string,
  repeat: Hold | null,
): Start {
  const key = keyOf(e);
  const past = pastSets(all, key, routineId);
  const history = liftDays(all, key);
  const wait = waiting(history);
  // While it waits, only what was known on the first of those days counts. Later the answers to the
  // days before it are too old, and a weight that was too hard would come back. A day that only
  // repeated the weight can say that it was too hard
  const wasHeldTired = (at: string) => wasHeld(history, e, at);
  const waits = wait?.days.filter(({ at, hard }) => !(hard && wasHeldTired(at)));
  const waitsAt = new Set(waits?.map(({ at }) => at));
  const known = all.filter(({ startedAt }) => !waitsAt.has(startedAt));
  // A weight that was too hard still is after a break, so the answers don't get too old
  const lastDay = liftDays(known, key).at(-1)?.date ?? today;
  const answers = signal(known, key, lastDay, wasHeldTired);

  const base = e.timed ? timedTarget(e, lastSets(past), answers) : baseTarget(e, past, answers);
  if (repeat) return { base, hold: { ...repeat, sets: sameSets(repeat.sets, e.sets) } };
  const again = heldAgain(history, e);
  if (again) return { base, hold: { ...again, sets: sameSets(again.sets, e.sets) } };
  if (!wait) return { base, hold: null };
  const sets = wait.sets ? sameSets(wait.sets, e.sets) : base.sets;
  return { base, hold: { sets, reason: wait.reason } };
}

/** The last time with a working set, as `timedTarget` wants it. */
function lastSets(past: ReturnType<typeof pastSets>): LoggedSet[] {
  const working = past.map((sets) => sets.filter(({ setType }) => !isWarmupOrDropSetType(setType)));
  return (working.find((sets) => sets.length > 0) ?? []).map(({ weight, reps, duration }) => ({
    ...{ kg: weight ?? 0, reps, seconds: duration ?? null, warmup: false },
  }));
}

/** `capped` is the last step. Nothing changes the sets after it. */
export function targetOf(
  e: RoutineExercise,
  item: DayItem,
  from: Start,
  history: LiftDay[],
  today: string,
  asPlanned: boolean,
): TargetView {
  const { base, hold } = from;
  const isPlanned = asPlanned || item.kind === "planned";
  const target = nextTarget(base, hold, isPlanned ? null : item);
  const why = target.from === "day" ? target.why : whyOf(e, target, from, history, today);
  return capped({ ...target, why }, e, history, item, today, asPlanned);
}

function whyOf(
  e: RoutineExercise,
  { sets }: TargetView,
  { base, hold: waits }: Start,
  history: LiftDay[],
  today: string,
): string {
  // After a day that only waited for a muscle to rest, the target goes up from its sets
  const hold = waits?.reason === "day" && mayGoUpTired(history, e, today) ? null : waits;
  const last = history.findLast((day) => day.sets.length > 0);
  // While the target waits, the last time isn't the one that it comes from
  const done = waits && last ? last.sets : base.last.map((set) => ({ ...set, warmup: false }));
  return explain({
    ...{ last: done, next: sets, range: [e.repsMin, e.repsMax], hold },
    // Only a target that waits can miss sets. Without it, the routine may just have more of them now
    planned: waits && last ? last.planned : done.length,
    assisted: isHelp(e.catalogId) && e.stepKg > 0,
    tooHard: !hold && !!last && wasTooHard(last),
    weighted: e.stepKg > 0,
  }).text;
}

/** The item with the final sets and reason, so that it never shows more weight than the target. */
function asShown(item: DayItem, { sets, why }: TargetView): DayItem {
  if (item.kind === "planned" || item.kind === "out") return item;
  return { ...item, sets: item.sets && sets, why };
}

/** A pain or a long break can make an exercise lighter that is planned otherwise. */
function changeOf({ kind }: DayItem, { from }: TargetView): Change["kind"] | null {
  if (kind === "out") return "out";
  if (from === "pain" || from === "light") return "light";
  return kind === "planned" ? null : kind;
}
