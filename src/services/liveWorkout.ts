import type { Muscle } from "../catalog/types";
import { isHelp } from "../core/assisted";
import { capped, mayGoUpTired, wasHeld } from "../core/capped";
import { momentOf, musclesOf } from "../core/body";
import type { Body, InjuryArea, Mark } from "../core/body";
import { dayPlan, stateToday } from "../core/dayPlan";
import { explain } from "../core/explain";
import type { OneStep } from "../core/explain";
import { withFreeWork, withoutHardFree } from "../core/freeWork";
import { withoutGuess } from "../core/guess";
import {
  heldAgain,
  isWarmupOrDropSetType,
  pastSets,
  pastSetsBoth,
  sameSets,
  signal,
  waiting,
  wasTooHard,
} from "../core/history";
import { easier } from "../core/loads";
import { newHere } from "../core/newHere";
import { isEasierAfter, liftDays, painsInRow } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import { isRepeatOver } from "../core/repeatEnds";
import type { Routine, RoutineExercise } from "../core/routineTypes";
import { addExercise, changeSet, removeExercise, restLeft, stopRest } from "../core/running";
import { withoutOpen } from "../core/takeOut";
import type { LiveExercise, LiveSession, LiveSet } from "../core/running";
import {
  asLastTime,
  baseTarget,
  fullTarget,
  lighterBase,
  nextTarget,
  timedTarget,
} from "../core/targets";
import type { BaseTarget, Hold } from "../core/targets";
import type { Change, DayItem, LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import type { FinishAnswers, WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { previewOf } from "./finishPreview";
import { withFirstWeights } from "./firstWeights";
import {
  chosenHurt,
  finishWorkout,
  painRecord,
  recordNow,
  saidAtFinish,
  toTarget,
} from "./finishRecord";
import type { Finished } from "./finishRecord";
import { lighterDay } from "./lighterStart";
import { inBodyTurn, markChanges, saidHurts, withMark } from "./liveBody";
import { written } from "./livePlan";
import { livePrograms } from "./livePrograms";
import { readTraining } from "./liveSettings";
import { nextDay, nextTime } from "./nextTime";
import type { ProgramServices } from "./programsTypes";
import { restAlarm } from "./restAlarm";
import { routinesNext } from "./routineNext";
import { retarget } from "./retarget";
import type { RestAlarm } from "./restAlarm";
import { snapshotRow, takeBack } from "./takeBack";
import type { Change as RowChange, LocalStore } from "./store/storeTypes";
import { hasTargets, isRepeat, isWorkout } from "./workoutRow";
import type {
  AddResult,
  DayView,
  FinishResult,
  FirstFrom,
  Running,
  SaidNow,
  StartResult,
  WorkoutServices,
  SwimFinisher,
} from "./workoutTypes";

/**
 * What the next target starts from, and what waits in place of it. `seen`: the days that it was made
 * from, where `withFreeWork` left some sets out. `oneStep`: those were fewer sets than the routine
 * has, so only one step of it counts.
 */
type Start = { base: BaseTarget; hold: Hold | null; seen?: LiftDay[]; oneStep?: OneStep | null };

const keyOf = ({ catalogId, ownId }: RoutineExercise): string => catalogId ?? ownId ?? "";

/** How long a write that failed waits for its second try, in milliseconds. */
const RETRY_AFTER = 5000;

const RUNNING = { kind: "running", id: "current" } as const;

/** For the finish of a preview, which must not touch the alarm of the rest. */
const NO_ALARM: RestAlarm = {
  set: async () => {},
  exact: async () => true,
  openExactSettings: async () => {},
};

/** The value of the row and its `change`, as this service last read or wrote them. */
type Saved = { value: Running; change: number };

/** The last start, change or discard of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

export function liveWorkout(
  store: LocalStore,
  body: BodyServices,
  alarm: RestAlarm = restAlarm(),
  programs: ProgramServices = livePrograms(store),
): WorkoutServices {
  let current: Running | null = null;
  let inRow: Saved | null = null;
  /** The marks of a pain that aren't saved yet, by id. They go into the same write as the workout. */
  const marksToSave = new Map<string, Mark | null>();
  /** The days on which "It hurts" was said, not saved yet. They go with the marks. */
  const saidToSave = new Map<Muscle, string | null>();
  const listeners = new Set<{ tell: () => void }>();
  let last: FinishResult | null = null;
  /** The answer to a second call of `finish`, until another workout starts or is thrown away. */
  let again: FinishResult | null = null;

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
  async function writeRunning(value: Running | null, more: RowChange[] = []): Promise<number> {
    const { change, changes } = await replacing(store, value);
    if (!(await written(store, [...changes, ...more])))
      throw new Error("The running workout has changed");
    return change + 1;
  }

  /** Without `ifChange`, so that a second try can't fail on what the first one saved. */
  const markRows = (): RowChange[] => [
    ...[...marksToSave].map(([id, value]): RowChange => ({ kind: "mark", id, value })),
    ...[...saidToSave].map(([muscle, value]): RowChange => ({ ...saidHurts(muscle), value })),
  ];
  const marksSaved = () => {
    marksToSave.clear();
    saidToSave.clear();
  };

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
    if (await written(store, [{ ...RUNNING, value, ifChange: change }, ...markRows()])) {
      inRow = { value, change: change + 1 };
      marksSaved();
      return;
    }
    const row = await store.row(RUNNING.kind, RUNNING.id);
    const isOther = isRunning(row?.value) && row.value.session.id !== value.session.id;
    if (row?.deleted || isOther) {
      addLog("[Lifting] The running workout has ended somewhere else", "WARNING");
      await takeSaved();
      return;
    }
    inRow = { value, change: await writeRunning(value, markRows()) };
    marksSaved();
  }

  /**
   * One that fails is logged. The value stays in memory, and the next change writes it too. That can
   * be minutes away, so it is `retried` once after a few seconds.
   */
  async function saveOrRetry(retried = true, afterRetry?: () => void): Promise<void> {
    try {
      await save();
    } catch (error) {
      addLog(`[Lifting] Could not save the running workout: ${error}`, "ERROR");
      if (!retried) return;
      setTimeout(() => void inTurn(() => saveOrRetry(false)).then(afterRetry), RETRY_AFTER);
    }
  }

  /**
   * Those that set a target. One that can't be read is left out and logged, and doesn't hide the
   * others.
   */
  async function finished(): Promise<WorkoutRecord[]> {
    const rows = await Promise.all([store.list<unknown>("workout"), store.list("lost-pain")]);
    const read = rows.flat().filter((value): value is WorkoutRecord => {
      if (isWorkout(value) && hasTargets(value)) return true;
      addLog(`[Lifting] Could not read workout ${(value as { id?: unknown } | null)?.id}`, "ERROR");
      return false;
    });
    return body.forTargets(read);
  }

  /** The finished workouts, and what hurt in the ones that weren't finished, also in this one. */
  async function known(): Promise<WorkoutRecord[]> {
    const all = await finished();
    const now = current && painRecord(current);
    return now ? [...all, now] : all;
  }

  async function firstFrom(today: string): Promise<FirstFrom> {
    const [workouts, bodyNow, { suggest }] = await Promise.all([
      known(),
      body.read(today),
      readTraining(store),
    ]);
    return { workouts, body: bodyNow, today, suggest };
  }

  /** The open marks, also those that aren't saved yet. */
  async function openMarks(today: string): Promise<Mark[]> {
    const saved = (await body.read(today)).marks.filter(({ id }) => !marksToSave.has(id));
    const waiting = [...marksToSave.values()].filter((mark) => mark !== null);
    return [...saved, ...waiting].filter(({ to }) => to === null);
  }

  /** The muscles of `said` that hurt since before today. A new mark isn't asked about today. */
  const hurtBefore = (marks: Mark[], said: Muscle[], today: string): Muscle[] =>
    marks
      .filter(
        ({ kind, from, muscle }) => kind === "hurt" && from.day < today && said.includes(muscle),
      )
      .map(({ muscle }) => muscle);

  /**
   * For what reads the marks and writes them. The turn of the workout is always the first of the two,
   * so that none of them waits for the other.
   */
  const inBothTurns = <T>(work: () => Promise<T>): Promise<T> =>
    inTurn(() => inBodyTurn(store, work));

  const remove = takeBack(store, inBothTurns);

  /** The pains chosen at Finish mark the body when the workout is thrown away, as at a finish. */
  async function markedAtFinish(r: Running, said: ReturnType<typeof chosenHurt>) {
    if (said.length === 0) return [];
    const now = { day: momentOf(new Date()).day, at: new Date().toISOString() };
    const bodyNow = { ...(await body.read(now.day)), marks: await openMarks(now.day) };
    const muscles = said.flatMap(({ area }) => musclesOf(area));
    for (const muscle of hurtBefore(bodyNow.marks, muscles, now.day)) {
      saidToSave.set(muscle, now.day);
    }
    const answers = { feel: null, hurt: said, repeat: [] };
    return markChanges(finishWorkout(r, answers, bodyNow, now).marks);
  }

  /** `next` with its marks becomes the running workout, and all of it is saved in one write. */
  async function take(
    next: Running,
    marks: [string, Mark | null][],
    said: [Muscle, string | null][],
    afterRetry?: () => void,
  ): Promise<void> {
    current = next;
    for (const [muscle, day] of said) saidToSave.set(muscle, day);
    for (const [id, mark] of marks) marksToSave.set(id, mark);
    tellAll();
    await saveOrRetry(true, afterRetry);
  }

  async function say(given: string, area: InjuryArea, today: string, stillUnsaved?: () => void) {
    if (!current) throw new Error("No workout is running");
    const all = await finished();
    const open = await openMarks(today);
    const again = hurtBefore(open, musclesOf(area), today);
    // For the Undo
    const saidBefore = new Map(
      await Promise.all(
        again.map(async (muscle) => {
          const day = saidToSave.has(muscle)
            ? saidToSave.get(muscle)!
            : await body.lastSaid(muscle);
          return [muscle, day] as const;
        }),
      ),
    );
    // Nothing waits from here to `take`, so no change can come in between
    const before = current;
    // A swim has no sets to lighten: what hurt is kept in its plan, and the parts follow the marks
    const lift = before.pool ? null : withPain(before, given, area);
    const said = lift?.now ?? { id: newUuid(), area };
    const next = lift
      ? lighterNow(lift.running, lift.now.key, liftDays(all, lift.now.key), today)
      : withWater(before, said as Water);
    const now = { day: today, at: new Date().toISOString() };
    const marks = withMark(open, musclesOf(area), "hurt", now);
    const rows = markChanges(marks).map(({ value }) => value as Mark);
    const isIt = ({ id }: Said) => id === said.id;
    const isSaved = () => !!inRow && saidIn(inRow.value).some(isIt);
    await take(
      next,
      rows.map((mark) => [mark.id, mark]),
      again.map((muscle) => [muscle, today]),
      () => {
        // Not one that was taken back, or thrown away with its workout, which keeps it
        if (current && saidIn(current).some(isIt) && !isSaved()) stillUnsaved?.();
        // The parts are read from the marks, which are in the store only now
        tellAll();
      },
    );
    const saved = isSaved();
    if (before.pool) tellAll();
    const undo = async () => {
      await unsay(before, next, said, marks, saidBefore);
      if (before.pool) tellAll();
    };
    return { saved, undo: () => inBothTurns(undo) };
  }

  /** `next` is what `said` made of `before`. What was changed since then stays. */
  async function unsay(
    before: Running,
    next: Running,
    said: Said,
    { opened, closed }: ReturnType<typeof withMark>,
    saidBefore: Map<Muscle, string | null>,
  ): Promise<void> {
    const isNow = async (mark: Mark) =>
      marksToSave.has(mark.id) || isSame(await store.get("mark", mark.id), mark);
    const unchanged = new Set<Mark>();
    for (const mark of [...opened, ...closed]) if (await isNow(mark)) unchanged.add(mark);

    const now = current;
    // After a second pain in the same exercise, the first one is no longer there
    if (now?.session.id !== before.session.id || !saidIn(now).some(({ id }) => id === said.id))
      return;
    const back = now.pool
      ? withoutWater(now, before, next, said.id!)
      : takenBack(now, before, next, said as SaidNow);
    const stillHurts = saidIn(back).flatMap(({ area, areasBefore = [] }) =>
      [area, ...areasBefore].flatMap(musclesOf),
    );
    const marks = opened
      .filter((mark) => unchanged.has(mark) && !stillHurts.includes(mark.muscle))
      .flatMap((mark): [string, Mark | null][] => [
        [mark.id, null],
        ...closed
          .filter((old) => old.muscle === mark.muscle && unchanged.has(old))
          .map((old): [string, Mark] => [old.id, { ...old, to: null }]),
      ]);
    const unsaid = [...saidBefore].filter(([muscle]) => !stillHurts.includes(muscle));
    await take(withCorrected(back), marks, unsaid);
  }

  // ---- Finish

  async function finishNow(
    a: FinishAnswers,
    today: string,
    swim?: SwimFinisher,
  ): Promise<FinishResult> {
    if (!current) await takeSaved();
    if (!current) {
      if (again) return again;
      throw new Error("No workout is running");
    }
    const running = current;
    const { id } = running.session;
    // Another service may have finished it, or a write that threw may have saved it
    let why: string | null = null;
    if (!(await isFinished(store, id))) why = await writeFinished(a, today, swim);
    const finished = current;
    current = null;
    inRow = null;
    // Not awaited, as in `discard`
    void alarm.set(null);
    // A swim has no targets
    const targets = finished.pool ? {} : await comingTargets(finished, today);
    last = again = { sessionId: id, targets, ...(why !== null && { why }) };
    tellAll();
    return last;
  }

  /** The record, what to repeat, the marks and the end of the running workout, all in one write. */
  async function writeFinished(
    a: FinishAnswers,
    today: string,
    swim: SwimFinisher | undefined,
  ): Promise<string | null> {
    for (;;) {
      const value = current!;
      const row = await store.row(RUNNING.kind, RUNNING.id);
      const isOther = isRunning(row?.value) && row.value.session.id !== value.session.id;
      if (row?.deleted || isOther) {
        await takeSaved();
        throw new Error("The running workout has ended somewhere else");
      }
      const bodyNow = { ...(await body.read(today)), marks: await openMarks(today) };
      const now = { day: today, at: new Date().toISOString() };
      if (value.pool && !swim) throw new Error("A swim is finished by the swims");
      const done = value.pool
        ? await swim!(value, a, bodyNow, now)
        : { ...finishWorkout(value, a, bodyNow, now), next: [], parts: null, why: null };
      const { record, holds, marks, next, parts, why } = done;
      // In `markRows`, so that a second try has them too
      const said = (Array.isArray(a.hurt) ? a.hurt : []).flatMap(({ area }) => musclesOf(area));
      for (const muscle of hurtBefore(bodyNow.marks, said, today)) saidToSave.set(muscle, today);
      const repeats = await holdRows(store, holds);
      const snapshot = await snapshotRow(store, record, repeats, marks, parts);
      const ended = await replacing(store, null);
      // A tick or a weight came in while we read
      if (current !== value) continue;
      const saved = await written(store, [
        // First, because `written` looks at the first one after a write that threw
        { kind: "workout", id: record.id, value: record, ifChange: 0 },
        ...repeats,
        ...next,
        // Before the new marks, which can close one of these
        ...markRows(),
        ...markChanges(marks),
        ...ended.changes,
        snapshot,
      ]);
      if (!saved) throw new Error("The running workout has changed");
      marksSaved();
      return why;
    }
  }

  /**
   * What `prepare` will say for the next workout, which is taken to be when this one has tired no
   * muscle any more. The workout is saved by now, so a failure here gives no targets and no error.
   */
  async function comingTargets(r: Running, today: string): Promise<Record<string, TargetView>> {
    try {
      const saved = await store.get<Routine>("routine", r.routineId ?? r.day.routine.id);
      const day = nextDay(today);
      const view = await services.prepare(routineNextTime(r, saved), day, []);
      const [all, bodyThen] = await Promise.all([known(), body.read(day)]);
      const said = async (of: DayView) => nextTime(of, all, bodyThen, day);
      const own = await said(view);
      if (r.routineId !== null) return own;
      const keys = Object.keys(own);
      const repeats = await Promise.all(keys.map(repeatOf));
      const ofRoutines = await routinesNext({
        ...{ store, id: r.session.id, keys, today, day, said },
        repeated: keys.filter((_, i) => repeats[i] !== null),
        open: (on) => liveWorkout(on, body.on(on), NO_ALARM),
      });
      return { ...own, ...ofRoutines };
    } catch (error) {
      addLog(`[Lifting] Could not work out what comes next time: ${error}`, "ERROR");
      return {};
    }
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
        return { state: "added", ...(from && { before }) };
      }
      if (old !== null && !from) throw new Error(`No exercise ${old} in the running workout`);

      const open = from?.sets.filter((set) => set.completedAt === null && !set.warmup).length;
      const e: RoutineExercise = {
        ...to,
        sets: open || to.sets,
        supersetGroup: from?.supersetGroup ?? null,
      };
      const routine: Routine = { ...liftOf(before.day.routine), exercises: [e] };
      // Sets that the person took out of the old one are still planned in its place
      const taken = from && open ? takenFrom(before, from) : 0;
      const bodyBefore = await body.read(today);
      const prepared = await services.prepare(routine, today, isAsPlanned ? [key] : []);
      const all = await known();
      const { suggest } = await readTraining(store);
      const bodyNow = await body.read(today);
      // A tick, a pain or another exercise can have come in between, so all of it is asked again
      if (current !== before || JSON.stringify(bodyNow) !== JSON.stringify(bodyBefore)) continue;

      const one = await withFirstWeights(prepared, {
        workouts: all,
        body: bodyNow,
        today,
        suggest,
      });
      const item = one.items[0];
      const target = one.targets[key];
      if (!item || !target) throw new Error(`No plan for ${key}`);
      if (item.kind === "out") return { state: "left-out", item };

      const made = toLive(e, target, lastDone(all, key));
      const done = from?.sets.filter((set) => set.completedAt !== null && !set.warmup).length ?? 0;
      const live = from?.supersetGroup
        ? { ...made, roundsBefore: (from.roundsBefore ?? 0) + done }
        : made;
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
          planned: { [key]: e.sets + taken, ...r.planned },
        };
      });
      return { state: "added", ...(from && { before }) };
    }
  }

  /** Only in a turn. Writes the row, or says what runs. */
  /** The name of the cardio workout that goes on, which stops a lift and a swim. */
  const runningCardio = async () =>
    (await store.get<{ session: { name: string } }>("cardio-running", "running"))?.session.name;

  async function put(running: Running): Promise<StartResult> {
    // The one in the row is from before the app was stopped
    if (!current) await takeSaved();
    if (current) return { state: "running", name: current.session.name };
    const cardio = await runningCardio();
    if (cardio) return { state: "running", name: cardio };
    inRow = { value: running, change: await writeRunning(running) };
    current = running;
    again = null;
    tellAll();
    return { state: "started" };
  }

  /** `finish` on a copy of the store, with what is only in memory. */
  function onCopy(answers: FinishAnswers, today: string, swim?: SwimFinisher) {
    const open = (on: LocalStore, its: BodyServices) => liveWorkout(on, its, NO_ALARM);
    const now: RowChange[] = current ? [{ ...RUNNING, value: current }] : [];
    return previewOf(open, store, body, [...now, ...markRows()], answers, today, swim);
  }

  const services: WorkoutServices = {
    prepare: async (routine, today, asPlanned) => {
      if (routine.sport !== "lift") throw new Error("prepare is for lifts and not for a swim");
      const [all, bodyNow, repeats, snapshots, { suggest }] = await Promise.all([
        known(),
        body.read(today),
        Promise.all(routine.exercises.map((e) => repeatOf(keyOf(e)))),
        store.list("snapshot"),
        readTraining(store),
      ]);

      const full: Record<string, TargetSet[]> = {};
      const starts = await Promise.all(
        routine.exercises.map(async (e, index): Promise<Start> => {
          const held = repeats[index] ?? null;
          const isOver = held !== null && isRepeatOver(all, snapshots, keyOf(e));
          // A program sets its own weights, so nothing is held for it
          const start = e.program
            ? { base: await programs.target(routine.id, e, all), hold: null }
            : startOf(e, all, routine.id, today, held, isOver, {
                body: bodyNow,
                snapshots,
              });
          full[keyOf(e)] = fullTarget(start.base, start.hold);
          return start;
        }),
      );
      const mayGoUp = routine.exercises
        .filter((e) => mayGoUpTired(liftDays(all, keyOf(e)), e, today))
        .map(keyOf);
      const isNew = (start: Start) => start.base.last.length === 0 && !start.hold;
      const firstTime = routine.exercises.flatMap((e, i) => (isNew(starts[i]!) ? [keyOf(e)] : []));
      const plan = dayPlan(
        ...([routine, bodyNow, today, full, asPlanned, mayGoUp] as const),
        ...([suggest, firstTime] as const),
      );

      const targets: Record<string, TargetView> = {};
      const items: DayItem[] = [];
      const changes: Change[] = [];
      routine.exercises.forEach((e, index) => {
        const key = keyOf(e);
        const item = plan.items[index];
        const start = starts[index];
        if (!item || !start) throw new Error(`No plan for ${key}`);
        const history = liftDays(all, key);
        const ruled = targetOf(e, item, start, history, today, asPlanned.includes(key));
        const isKept = suggest || !!e.program;
        const next = isKept ? ruled : asLastTime(key, ruled, start.base.last);
        const hurtsNow = isHurtOn(current, key, today) && next.from === "pain" && !item.because;
        const target = hurtsNow ? hurting(next, nowWhy(e, next.full, next.sets)) : next;
        const shown = asShown(item, target);
        const kind = changeOf(item, target);
        targets[key] = target;
        items.push(shown);
        const why = kind === "out" ? item.why : target.why;
        // A hold that says nothing is no change to tell about
        const isNews = firstTime.includes(key) ? item.why : why;
        if (kind && (kind !== "hold" || isNews)) {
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
        const cardio = await runningCardio();
        if (cardio) return { state: "running", name: cardio };

        const prepared = await services.prepare(routine, today, asPlanned);
        const from = await firstFrom(today);
        const { body: bodyNow } = from;
        const day = await lighterDay(store, await withFirstWeights(prepared, from));
        // `prepare` has thrown for a swim
        if (routine.sport !== "lift") throw new Error("start is for lifts and not for a swim");
        const { exercises } = routine;
        const isAllOut = day.items.every(({ kind }) => kind === "out");
        // An empty workout has nothing that could be left out
        if (exercises.length > 0 && isAllOut) return { state: "left-out", items: day.items };

        const saved = await store.get<Routine>("routine", routine.id);
        const savedExercises = saved?.sport === "lift" ? saved.exercises : [];
        const running: Running = {
          // Nothing runs yet, so these are the finished ones
          session: sessionOf(day, exercises, from.workouts),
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
          pool: null,
        };
        return put(running);
      });
    },
    begin: (given) => {
      const running = structuredClone(given);
      return inTurn(() => put(running));
    },
    running: () => current,
    finish: (answers, today, swim) => {
      const a = structuredClone(answers);
      return inBothTurns(() => finishNow(a, today, swim));
    },
    preview: (answers, today) => {
      // A swim changes no target
      if (current?.pool) return Promise.resolve({});
      return onCopy(answers, today).then((result) => result?.targets ?? {});
    },
    previewWhy: async (answers, today, swim) => (await onCopy(answers, today, swim))?.why ?? null,
    saved: () => last,
    remove: (id) =>
      inBothTurns(async () => {
        const running = current ?? (await savedRunning(store))?.value ?? null;
        const undo = await remove(id, running);
        if (last?.sessionId === id) last = again = null;
        return undo;
      }),
    discard: () =>
      inBothTurns(async () => {
        const value = current ?? (await savedRunning(store))?.value;
        const said = chosenHurt(value ? saidAtFinish(value).answer.chosen : {});
        const lost = value ? painRecord(value, said) : null;
        const pain: RowChange[] = lost ? [{ kind: "lost-pain", id: lost.id, value: lost }] : [];
        const marks = value ? await markedAtFinish(value, said) : [];
        await writeRunning(null, [...markRows(), ...marks, ...pain]);
        marksSaved();
        current = null;
        inRow = null;
        again = null;
        // Not awaited, because it can wait for an answer about the permission
        void alarm.set(null);
        tellAll();
      }),
    firstFrom,
    suggestChanged: async (today) => {
      const r = current ?? (await savedRunning(store))?.value;
      if (!r || r.day.routine.sport !== "lift") return;
      const prepared = await services.prepare(r.day.routine, today, r.asPlanned);
      const day = await withFirstWeights(prepared, await firstFrom(today));
      await services.change((now) => retarget(now, day));
    },
    change: async (f, back) => {
      if (!current) return;
      const before = current;
      current = withPainKept(before, f(before), back);
      // In the queue before anyone hears of it, so a discard comes after it
      const saving = inTurn(() => saveOrRetry());
      const endsAt = current.session.rest?.endsAt ?? null;
      const was = before.session.rest?.endsAt ?? null;
      // A rest that is over keeps its notification, which can come a moment late
      const isOver = endsAt === null && was !== null && Date.parse(was) <= Date.now();
      if (endsAt !== was && !isOver) void alarm.set(endsAt);
      if (current !== before) tellAll();
      await saving;
    },
    hurts: (key, area, today, stillUnsaved) =>
      inBothTurns(() => say(key, area, today, stillUnsaved)),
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

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- It hurts

type Water = NonNullable<NonNullable<Running["pool"]>["hurt"]>[number];
type Said = { id?: string; area: InjuryArea; areasBefore?: InjuryArea[] };

/** What was said to hurt during the workout, of every sport. */
const saidIn = (r: Running): Said[] => (r.pool ? (r.pool.hurt ?? []) : r.hurt);

/** A yes to "Do it anyway" that was given before this pain no longer counts. */
function withWater(r: Running, said: Water): Running {
  const pool = r.pool!;
  const accepted = Object.fromEntries(
    Object.entries(pool.accepted).filter(([, loads]) => !loads.some((l) => l.area === said.area)),
  );
  return { ...r, pool: { ...pool, accepted, hurt: [...(pool.hurt ?? []), said] } };
}

/** `now` without the pain, and with the choices that it took away when it made `next`. */
function withoutWater(now: Running, before: Running, next: Running, id: string): Running {
  const pool = now.pool!;
  const dropped = Object.entries(before.pool!.accepted).filter(
    ([i]) => !(i in next.pool!.accepted),
  );
  const accepted = { ...Object.fromEntries(dropped), ...pool.accepted };
  return { ...now, pool: { ...pool, accepted, hurt: pool.hurt!.filter((one) => one.id !== id) } };
}

/** The running workout as a day for the rule. Throws when nothing was done and nothing hurt. */
export function runningDay(r: Running, key: string): LiftDay {
  const [day] = liftDays([recordNow(r)], key);
  if (!day) throw new Error(`Nothing was done or hurt in ${key}`);
  return day;
}

const dayOf = (r: Running): string => momentOf(new Date(r.session.startedAt)).day;

const isHurtOn = (r: Running | null, key: string, today: string): boolean =>
  !!r && dayOf(r) === today && r.hurt.some((hurt) => hurt.key === key);

/** A routine can have an exercise twice, and both have one target. */
const workingSets = ({ exercises }: LiveSession, key: string): LiveSet[] =>
  exercises.filter((e) => e.key === key).flatMap(({ sets }) => sets.filter((set) => !set.warmup));

/**
 * The pain is about all sets until now, or about the open ones when none was done since the last. In a
 * program the heaviest set counts, so a second pain there is only about the sets since the first.
 */
function withPain(r: Running, given: string, area: InjuryArea): { running: Running; now: SaidNow } {
  const { exercises } = r.session;
  const live = exercises.find((e) => e.entryId === given) ?? exercises.find((e) => e.key === given);
  if (!live) throw new Error(`No exercise ${given} in the running workout`);
  const { key, name } = live;
  // A guess that nobody lifted goes before the pain, so that it isn't the weight that hurt
  r = { ...r, session: withoutGuess(r.session, key, r.day.targets[key]) };
  const sets = workingSets(r.session, key);
  const open = sets.filter(({ completedAt }) => completedAt === null);
  const done = sets.filter(({ completedAt }) => completedAt !== null);
  const last = r.hurt.find((hurt) => hurt.key === key);
  const isNew = ({ id, completedAt }: LiveSet) => last?.seen?.[id] !== completedAt;
  const isAboutOpen = done.length === 0 || (!!last && open.length > 0 && !done.some(isNew));
  const isProgram = liftOf(r.day.routine).exercises.some((e) => keyOf(e) === key && e.program);
  const isSinceLast = !isAboutOpen && isProgram && done.some((set) => last && isNew(set));
  const hurt = isAboutOpen ? open : isSinceLast ? done.filter(isNew) : done;
  const tickedAt = (of: LiveSet[]) =>
    Object.fromEntries(of.map(({ id, completedAt }) => [id, completedAt]));
  const now: SaidNow = {
    ...{ id: newUuid(), key, name, area },
    ...(last && { areasBefore: [...(last.areasBefore ?? []), last.area] }),
    pain: { after: isAboutOpen || isSinceLast ? 0 : done.length, bar: hurt.map(toTarget) },
    // The done sets of `bar`, in its order, so that a corrected weight of one counts too
    ...{ doneThen: tickedAt(isAboutOpen ? [] : hurt), seen: tickedAt(done) },
  };
  const withNow = (one: SaidNow) => ({
    running: { ...r, hurt: [...r.hurt.filter((other) => other.key !== key), one] },
    now: one,
  });
  const next = withNow(now);
  if (!last || !isLighterAfter(r, next.running, key)) return next;
  // The person had typed more since the first pain, which is still the one that counts
  return withNow({ ...now, pain: last.pain, doneThen: last.doneThen });
}

/** If the pain in `a` allows less than the one in `b`. */
function isLighterAfter(a: Running, b: Running, key: string): boolean {
  const e = liftOf(a.day.routine).exercises.find((one) => keyOf(one) === key);
  return !!e && isEasierAfter(runningDay(a, key), runningDay(b, key), e, dayOf(a));
}

/** What each open set becomes by the rule for the next time. `past` has the workouts before it. */
function lowered(
  r: Running,
  key: string,
  past: LiftDay[],
  today: string,
): { set: LiveSet; to: TargetSet }[] {
  const e = liftOf(r.day.routine).exercises.find((one) => keyOf(one) === key);
  const target = r.day.targets[key];
  if (!e || !target) return [];
  // With the sets that are done, so that each set has its own place in the target
  const working = workingSets(r.session, key);
  const now = { ...target, sets: working.map(toTarget) };
  const history = [...past, runningDay(r, key)];
  const { sets } = capped(now, e, history, null, today, r.asPlanned.includes(key));
  return working.flatMap((set, index) => {
    const to = sets[index];
    return set.completedAt === null && to ? [{ set, to }] : [];
  });
}

const withSets = (s: LiveSession, sets: { set: LiveSet; to: TargetSet }[]): LiveSession =>
  sets.reduce(
    (rest, { set, to }) =>
      isSame(toTarget(set), toTarget({ ...set, ...to }))
        ? rest
        : changeSet(rest, set.id, { kg: to.kg, reps: to.reps, seconds: to.seconds }),
    s,
  );

/** The open sets as they come next time, with the reason in the target. */
function lighterNow(r: Running, key: string, past: LiftDay[], today: string): Running {
  const open = lowered(r, key, past, today);
  const e = liftOf(r.day.routine).exercises.find((one) => keyOf(one) === key);
  const target = r.day.targets[key];
  if (open.length === 0 || !e || !target) return r;
  const why = nowWhy(
    e,
    open.map(({ set }) => toTarget(set)),
    open.map(({ to }) => to),
  );
  const pains = painsInRow([...past, runningDay(r, key)], today);
  const targets = { ...r.day.targets, [key]: hurting({ ...target, from: "pain", pains }, why) };
  return { ...r, session: withSets(r.session, open), day: { ...r.day, targets } };
}

/** The pain knows a corrected weight of a set that hurt, because the set can go later. */
function withCorrected(r: Running): Running {
  const sets = r.session.exercises.flatMap((live) => live.sets);
  const hurt = r.hurt.map((one) => {
    const { pain, doneThen } = one;
    if (!doneThen || Object.keys(doneThen).length === 0) return one;
    const bar = Object.entries(doneThen).flatMap(([id, at], index) => {
      const set = sets.find((live) => live.id === id && live.completedAt === at);
      return (set && toTarget(set)) ?? pain.bar[index] ?? [];
    });
    return isSame(bar, pain.bar) ? one : { ...one, pain: { ...pain, bar } };
  });
  return hurt.every((one, index) => one === r.hurt[index]) ? r : { ...r, hurt };
}

/** A set that comes into an exercise that hurt is never as heavy as the one that hurt. */
function withPainKept(before: Running, changed: Running, back: string[] = []): Running {
  if (changed.hurt.length === 0 || changed.session === before.session) return changed;
  const after = withCorrected(changed);
  const had = before.session.exercises.flatMap(({ sets }) => sets.map(({ id }) => id));
  const old = new Set([...had, ...back]);
  const added = after.hurt
    .filter(({ key }) => workingSets(after.session, key).some(({ id }) => !old.has(id)))
    .flatMap(({ key }) => lowered(after, key, [], dayOf(after)))
    .filter(({ set }) => !old.has(set.id));
  return added.length > 0 ? { ...after, session: withSets(after.session, added) } : after;
}

/** `now` without the pain `said`, which made `next` of `before`. */
function takenBack(now: Running, before: Running, next: Running, said: SaidNow): Running {
  const { key } = said;
  const given = workingSets(next.session, key);
  const isAsGiven = (id: string) => {
    const [set, was] = [workingSets(now.session, key), given].map((sets) =>
      sets.find((one) => one.id === id),
    );
    return !!set && !!was && set.completedAt === null && isSame(toTarget(set), toTarget(was));
  };
  const sets = workingSets(before.session, key)
    .filter(({ id }) => isAsGiven(id))
    .map((set) => ({ set: given.find(({ id }) => id === set.id) ?? set, to: toTarget(set) }));
  const target = before.day.targets[key];
  const isTargetGiven = isSame(now.day.targets[key], next.day.targets[key]);
  return {
    ...now,
    session: withSets(now.session, sets),
    hurt: now.hurt.flatMap((one) =>
      one.id === said.id ? before.hurt.filter((old) => old.key === key) : [one],
    ),
    day:
      target && isTargetGiven
        ? { ...now.day, targets: { ...now.day.targets, [key]: target } }
        : now.day,
  };
}

const SKIP_IT = "Skip it or swap it today.";

/** The target with the reason for what hurts now. */
function hurting({ stays: _, ...target }: TargetView, why: string): TargetView {
  return { ...target, why, ...(why === SKIP_IT && { stays: true }) };
}

/** The line above the sets while it hurts. */
function nowWhy(e: RoutineExercise, before: TargetSet[], sets: TargetSet[]): string {
  const isOther = (field: "kg" | "reps" | "seconds") =>
    sets.some((set, index) => set[field] !== (before[index] ?? before.at(-1))?.[field]);
  if (isOther("kg")) {
    if (isHelp(e.catalogId)) return "More help now, because it hurts.";
    if (sets.every(({ kg }) => kg === 0)) return "Without extra weight now, because it hurts.";
    return "Lighter now, because it hurts.";
  }
  if (isOther("seconds")) return "Shorter today, because it hurts.";
  if (isOther("reps")) return "Fewer reps today, because it hurts.";
  return SKIP_IT;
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

/** A row `hold` for each of `holds`. An old one that can't be read is copied first. */
async function holdRows(store: LocalStore, holds: Finished["holds"]): Promise<RowChange[]> {
  const lost = await store.unreadable(["hold"]);
  const rows = await Promise.all(
    Object.entries(holds).map(async ([key, value]): Promise<RowChange[]> => {
      const row = await store.row("hold", key);
      const old = row
        ? !row.deleted && !isRepeat(row.value) && row
        : lost.find(({ id, link }) => id === key && !link);
      const write: RowChange = { kind: "hold", id: key, value };
      if (old) {
        const copy = `unreadable-hold-${key}-${old.change}`;
        return [write, { kind: "snapshot", id: copy, value: old }];
      }
      // Nothing to delete without a row
      return value !== null || (row && !row.deleted) ? [write] : [];
    }),
  );
  return rows.flat();
}

/**
 * The saved routine, and what was added to this workout. Without a saved one, the exercises of this
 * workout with the sets of their routine.
 */
function routineNextTime({ day, planned }: Running, saved: Routine | null): Routine {
  const today = liftOf(day.routine);
  const asPlanned = (e: RoutineExercise) => ({ ...e, sets: planned[keyOf(e)] ?? e.sets });
  if (saved?.sport !== "lift") return { ...today, exercises: today.exercises.map(asPlanned) };
  const keys = new Set(saved.exercises.map(keyOf));
  const added = today.exercises.filter((e) => !keys.has(keyOf(e))).map(asPlanned);
  return { ...saved, exercises: [...saved.exercises, ...added] };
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

/** How many sets the person took out of `from`. A program has its own number of sets. */
function takenFrom({ day, planned }: Running, from: LiveExercise): number {
  const target = day.targets[from.key];
  const isProgram = liftOf(day.routine).exercises.some((e) => keyOf(e) === from.key && e.program);
  const had = isProgram ? target?.sets.length : (planned[from.key] ?? 0) - (target?.left ?? 0);
  return Math.max(0, (had ?? 0) - from.sets.filter((set) => !set.warmup).length);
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
  isOver: boolean,
  { body, snapshots }: { body: Body; snapshots: unknown[] },
): Start {
  const key = keyOf(e);
  const held = stateToday(e, body, today) !== null;
  const free = withFreeWork(all, e, routineId, today, held);
  const used = free?.workouts ?? all;
  // Light work elsewhere doesn't end a repeat either
  const ended = isOver && (!free || isRepeatOver(used, snapshots, key));
  // After a repeat the routine starts from the lighter of its own and the other, as before
  const [past, anywhere] = pastSetsBoth(used, key, routineId, false, !!free && !ended);
  const history = liftDays(used, key);
  const wait = waiting(history);
  // While it waits, only what was known on the first of those days counts. Later the answers to the
  // days before it are too old, and a weight that was too hard would come back. A day that only
  // repeated the weight can say that it was too hard
  const wasHeldTired = (at: string) => wasHeld(history, e, at);
  const waits = wait?.days.filter(({ at, hard }) => !(hard && wasHeldTired(at)));
  const waitsAt = new Set(waits?.map(({ at }) => at));
  const known = used.filter(({ startedAt }) => !waitsAt.has(startedAt));
  // A weight that was too hard still is after a break, so the answers don't get too old
  const lastDay = liftDays(known, key).at(-1)?.date ?? today;
  const answers = signal(known, key, lastDay, wasHeldTired);

  const baseOf = (from: typeof past) => {
    const made = e.timed ? timedTarget(e, lastSets(from), answers) : baseTarget(e, from, answers);
    const fit = free?.fit(made.sets, made.last);
    return fit ? { ...made, sets: fit.sets, oneStep: fit.step } : { ...made, oneStep: null };
  };
  // The routine's own history can be older than the workout that ended the repeat
  // One elsewhere that felt too hard never raises a routine that has a past of its own
  const hasOwn = all.some((w) => w.routineId === routineId && liftDays([w], key).length > 0);
  const without = !free && hasOwn ? withoutHardFree(all, key) : null;
  const calmer = without && baseOf(pastSets(without, key, routineId));
  const [ofOwn, other] = [baseOf(past), ended ? baseOf(anywhere) : calmer];
  const lighter = other && lighterBase(e, ofOwn, other) === other ? other : ofOwn;
  // Never more reps or seconds than before either, which a pain can have made fewer
  const base =
    calmer && lighter === calmer
      ? { ...calmer, sets: noMoreThan(calmer.sets, ofOwn.sets) }
      : lighter;
  if (repeat && !ended) {
    // Exactly the sets that were chosen, unless the routine has another number of them by now
    const sets = repeat.planned === e.sets ? repeat.sets : sameSets(repeat.sets, e.sets);
    return { base, seen: history, hold: { ...repeat, sets } };
  }
  const again = heldAgain(history, e);
  if (again) {
    let sets = sameSets(again.sets, e.sets);
    // The last time can be of another routine with more weight. Without the pain this routine
    // would ask for its own, and a pain must not bring the heavier one
    if (history.findLast((day) => day.sets.length > 0)?.hurtAway) {
      const past = pastSets(all, key, routineId, true);
      const usual = e.timed
        ? timedTarget(e, lastSets(past), answers)
        : baseTarget(e, past, answers);
      sets = sets.map((set, i) => {
        const { kg } = usual.sets[i] ?? usual.sets.at(-1) ?? set;
        return { ...set, kg: easier(e, set.kg, kg) };
      });
    }
    return { base, seen: history, hold: { ...again, sets } };
  }
  if (!wait) return { base, seen: history, hold: null, oneStep: base.oneStep };
  const sets = wait.sets ? sameSets(wait.sets, e.sets) : noMoreThanHurt(base.sets, wait.days);
  return { base, seen: history, hold: { sets, reason: wait.reason } };
}

/**
 * The base counts from the day that hurt, and after a repeat it would ask for more reps than that
 * day did.
 */
function noMoreThanHurt(sets: TargetSet[], days: LiftDay[]): TargetSet[] {
  const full = days.find((day) => day.pain !== null && day.full?.length)?.full;
  if (!full) return sets;
  return noMoreThan(sets, full);
}

/** The reps and seconds of `sets`, and at most those of `full`. The weights stay. */
function noMoreThan(sets: TargetSet[], full: TargetSet[]): TargetSet[] {
  const least = (a: number | null, b: number | null) =>
    a === null || b === null ? a : Math.min(a, b);
  return sets.map((set, index) => {
    const most = (full[index] ?? full.at(-1))!;
    return { ...set, reps: least(set.reps, most.reps), seconds: least(set.seconds, most.seconds) };
  });
}

/** The last time with a working set, as `timedTarget` wants it. */
function lastSets(past: ReturnType<typeof pastSetsBoth>[number]): LoggedSet[] {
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
  // Without a last time a day that holds has no weight to hold, and the help for it stays
  const isNew = item.kind === "hold" && base.last.length === 0 && !hold;
  const target = nextTarget(base, hold, isPlanned || isNew ? null : item);
  const hasWhy = target.from === "day" || target.from === "program";
  const own = hasWhy ? target.why : whyOf(e, target, from, from.seen ?? history, today);
  const why = isNew && !isPlanned ? [item.why, own].filter(Boolean).join(" ") : own;
  const view = capped({ ...target, why }, e, history, item, today, asPlanned);
  return newHere(view, item, e, history, today);
}

function whyOf(
  e: RoutineExercise,
  { sets }: TargetView,
  { base, hold: waits, oneStep = null }: Start,
  history: LiftDay[],
  today: string,
): string {
  // After a day that only waited for a muscle to rest, the target goes up from its sets
  const last = history.findLast((day) => day.sets.length > 0);
  // After a first time there was no target that could stay
  const isFirst = history.filter((day) => day.sets.length > 0).length === 1;
  const isNothing = waits?.reason === "unfinished" && isFirst;
  const isFree = waits?.reason === "day" && mayGoUpTired(history, e, today);
  const hold = isFree || isNothing ? null : waits;
  // While the target waits, the last time isn't the one that it comes from
  const done = waits && last ? last.sets : base.last.map((set) => ({ ...set, warmup: false }));
  // Fewer sets than the routine in a workout from elsewhere are no reason for a harder version
  const isFew = !waits && last?.asked === null && done.length < e.sets;
  return explain({
    removed: waits && last && !isNothing ? (last.removed ?? 0) : 0,
    ...{ last: done, next: sets, range: [e.repsMin, e.repsMax], hold },
    // Only a target that waits can miss sets. Without it, the routine may just have more of them now
    planned: waits && last && !isNothing ? last.planned : isFew ? e.sets : done.length,
    had: waits && last && !isNothing ? last.had : undefined,
    assisted: isHelp(e.catalogId) && e.stepKg > 0,
    oneStep,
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
