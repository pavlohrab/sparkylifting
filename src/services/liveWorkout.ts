import { capped } from "../core/capped";
import { dayPlan, stateToday } from "../core/dayPlan";
import { isWarmupOrDropSetType, pastSets } from "../core/history";
import { liftDays } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import { removeExercise, restLeft, stopRest } from "../core/running";
import type { LiveExercise, LiveSession } from "../core/running";
import { nextTarget } from "../core/targets";
import type { Change, DayItem, LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { written } from "./livePlan";
import { restAlarm } from "./restAlarm";
import type { RestAlarm } from "./restAlarm";
import type { Change as RowChange, LocalStore } from "./store/storeTypes";
import { hasTargets, isWorkout } from "./workoutRow";
import type { DayView, Running, WorkoutServices } from "./workoutTypes";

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

  const services: WorkoutServices = {
    prepare: async (routine, today, asPlanned) => {
      if (routine.sport !== "lift") throw new Error("prepare is for lifts and not for a swim");
      const [all, bodyNow] = await Promise.all([finished(), body.read(today)]);

      const full: Record<string, TargetSet[]> = {};
      for (const e of routine.exercises) full[keyOf(e)] = lastTime(e, all, routine.id);
      const plan = dayPlan(routine, bodyNow, today, full, asPlanned);

      const targets: Record<string, TargetView> = {};
      const items: DayItem[] = [];
      const changes: Change[] = [];
      routine.exercises.forEach((e, index) => {
        const key = keyOf(e);
        const item = plan.items[index];
        if (!item) throw new Error(`No plan for ${key}`);
        const history = liftDays(all, key);
        const target = targetOf(e, item, full[key] ?? [], history, today, asPlanned.includes(key));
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

/** What was done last time, for as many sets as the routine has. A missing set repeats the last. */
function lastTime(e: RoutineExercise, all: WorkoutRecord[], routineId: string): TargetSet[] {
  // A workout with only warm-ups says nothing, so the one before it is the last time
  const done =
    pastSets(all, keyOf(e), routineId)
      .map((sets) => sets.filter(({ setType }) => !isWarmupOrDropSetType(setType)))
      .find((sets) => sets.length > 0) ?? [];
  return Array.from({ length: e.sets }, (_, index) => {
    const set = done[index] ?? done.at(-1);
    const kg = set?.weight ?? 0;
    // A set without a rep is nothing to repeat
    if (e.timed) return { kg, reps: null, seconds: set?.duration || e.repsMin };
    return { kg, reps: set?.reps || e.repsMin, seconds: null };
  });
}

/** `capped` is the last step. Nothing changes the sets after it. */
export function targetOf(
  e: RoutineExercise,
  item: DayItem,
  full: TargetSet[],
  history: LiftDay[],
  today: string,
  asPlanned: boolean,
): TargetView {
  const target = nextTarget({ sets: full, last: full, why: "", from: "rule" }, null, item);
  return capped(target, e, history, item, today, asPlanned);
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
