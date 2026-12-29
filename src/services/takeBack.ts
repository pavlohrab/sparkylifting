/**
 * Takes a finished workout back. The workout and its snapshot go in one write, and what its finish
 * changed goes back in the same write: what to repeat where `takeBackHolds` says so, and the rest
 * for the newest workout. Whenever it isn't clear that a mark comes only from this workout, it stays.
 */
import { momentOf, musclesOf } from "../core/body";
import type { Mark } from "../core/body";
import type { Muscle } from "../catalog/types";
import { hadPain } from "../core/painCap";
import { isPool } from "../core/routineTypes";
import type { Routine } from "../core/routineTypes";
import { isSnapshot, newestSnapshot } from "../core/snapshot";
import type { FinishSnapshot } from "../core/snapshot";
import type { TodayChoice } from "../core/week";
import type { WorkoutRecord } from "../core/workoutTypes";
import { written } from "./livePlan";
import type { Change, LocalStore } from "./store/storeTypes";
import { fill, slotsAfter, step, withHolds } from "./takeBackHolds";
import type { Kept, Step } from "./takeBackHolds";
import { isRepeat, isWorkout } from "./workoutRow";
import type { Running } from "./workoutTypes";

type Undo = { undo(): Promise<void> };
type Turn = <T>(work: () => Promise<T>) => Promise<T>;
const CHOICE = { kind: "setting", id: "choice-today" } as const;
const TRIES = 3;

/** The row of the snapshot, for the write of the finish. `writes` are those of the holds. */
export async function snapshotRow(
  store: LocalStore,
  { id, finishedAt, savedAt = finishedAt }: WorkoutRecord,
  writes: Change[],
  { opened, closed }: { opened: Mark[]; closed: Mark[] },
  parts: FinishSnapshot["parts"] = null,
): Promise<Change> {
  const holds: FinishSnapshot["holds"] = {};
  for (const write of writes) {
    if (write.kind !== "hold") continue;
    const old = await store.get<unknown>("hold", write.id);
    holds[write.id] = isRepeat(old) ? old : null;
  }
  const value: FinishSnapshot = {
    // When the marks were set, also when the workout ended earlier
    ...{ sessionId: id, finishedAt: savedAt, holds },
    marks: { opened: opened.map((m) => m.id), closed: closed.map((m) => m.id) },
    choice: await store.get<TodayChoice>(CHOICE.kind, CHOICE.id),
    parts,
  };
  return { kind: "snapshot", id, value, ifChange: 0 };
}

/**
 * The marks as they were before the finish. `running` is the workout that goes on. A pain stays
 * from the next day on, because Train asks about it then and "Yes, still" changes no mark.
 */
export async function marksBack(
  store: LocalStore,
  snapshot: Pick<FinishSnapshot, "sessionId" | "finishedAt" | "marks">,
  running: Running | null,
  /** When the marks were set or closed. A cardio pain can be told before the end. */
  toldAt: string[] = [snapshot.finishedAt],
): Promise<(Step | null)[]> {
  const { sessionId, finishedAt, marks } = snapshot;
  // Cardio notes each pain that it was told, also of a workout that wasn't saved
  const inCardio = await store.get<{ at: number }>("cardio-you", "pain");
  const toldSince = !!inCardio && inCardio.at > Date.parse(finishedAt);
  // A pain that was said later opens no second mark, and its record doesn't know where it was
  const later =
    toldSince ||
    [...(await store.list<unknown>("workout")), ...(await store.list<unknown>("lost-pain"))].some(
      (w) =>
        isWorkout(w) &&
        w.id !== sessionId &&
        Date.parse(w.savedAt ?? w.finishedAt) > Date.parse(finishedAt) &&
        hadPain(w),
    );
  const stillHurts = new Set<Muscle>(
    [
      ...(running?.hurt ?? []).flatMap(({ area, areasBefore = [] }) => [area, ...areasBefore]),
      ...(running?.pool?.hurt ?? []).map(({ area }) => area),
    ].flatMap(musclesOf),
  );
  const today = momentOf(new Date()).day;
  const all = await store.list<Mark>("mark");
  const gone = all.filter(
    (mark) =>
      marks.opened.includes(mark.id) &&
      mark.to === null &&
      toldAt.includes(mark.from.at) &&
      mark.from.day === today &&
      !later &&
      !stillHurts.has(mark.muscle),
  );
  const open = all.filter((mark) => mark.to === null && !gone.includes(mark));
  const reopened = all.filter(
    (mark) =>
      marks.closed.includes(mark.id) &&
      !!mark.to &&
      toldAt.includes(mark.to.at) &&
      !open.some(({ muscle }) => muscle === mark.muscle),
  );
  return Promise.all([
    ...gone.map(({ id }) => step(store, "mark", id, null)),
    ...reopened.map((mark) => step(store, "mark", mark.id, { ...mark, to: null })),
  ]);
}

/** What only the finish of the newest workout gives back. */
async function allBack(
  store: LocalStore,
  snapshot: FinishSnapshot,
  running: Running | null,
): Promise<(Step | null)[]> {
  const { choice, parts } = snapshot;
  const steps = [await step(store, CHOICE.kind, CHOICE.id, choice)];
  const routine = parts && (await store.get<Routine>("routine", parts.routineId));
  // Parts that were edited after the finish stay as they are
  if (parts && isPool(routine) && JSON.stringify(routine.parts) === JSON.stringify(parts.left)) {
    steps.push(await step(store, "routine", routine.id, { ...routine, parts: parts.parts }));
  }
  return [...steps, ...(await marksBack(store, snapshot, running))];
}

const snapshots = async (store: LocalStore): Promise<FinishSnapshot[]> =>
  (await store.list<unknown>("snapshot")).filter(isSnapshot);

type Removal = {
  /** The workout is first. */
  steps: Step[];
  own: FinishSnapshot | undefined;
  /** What the finish left to repeat, for Undo. */
  left: Map<string, Kept>;
};

/** Also for a workout without a snapshot, such as an imported one. `null` when it isn't there. */
async function removal(
  store: LocalStore,
  id: string,
  running: Running | null,
): Promise<Removal | null> {
  const workout = await step(store, "workout", id, null);
  if (!workout) return null;
  const all = await snapshots(store);
  const own = all.find((s) => s.sessionId === id);
  if (!own) return { steps: [workout], own, left: new Map() };
  const slots = await slotsAfter(store, all, own, workout.before);
  const rest = [
    ...(await fill(store, slots, (key) => own.holds?.[key])),
    ...(newestSnapshot(all) === own ? await allBack(store, own, running) : []),
  ];
  // The workout is first, because `written` looks at the first one after a write that threw
  const steps = [workout, await step(store, "snapshot", id, null), ...rest];
  return {
    steps: steps.filter((s) => s !== null),
    own,
    left: new Map(slots.map(({ key, value }) => [key, value])),
  };
}

/**
 * The snapshot and what to repeat, as they belong between the finishes that are there now. So Undo
 * never puts a repeat over what a newer workout left.
 */
async function holdsAgain(
  store: LocalStore,
  { steps, own, left }: Removal,
): Promise<(Step | null)[]> {
  if (!own) return [];
  const slots = await slotsAfter(store, await snapshots(store), own, steps[0]!.before);
  const before = slots.map(({ key, value }): [string, Kept] => [key, value]);
  return [
    await step(store, "snapshot", own.sessionId, withHolds(own, before)),
    ...(await fill(store, slots, (key) => left.get(key))),
  ];
}

/** Writes the workout again, and each other old value where nothing has changed it since. */
async function putBack(store: LocalStore, removed: Removal): Promise<void> {
  const [workout, ...rest] = removed.steps;
  for (let tries = 0; tries < TRIES; tries++) {
    const row = await store.row("workout", workout!.id);
    // Undone before
    if (!row?.deleted) return;
    const changes: Change[] = [
      { kind: "workout", id: row.id, value: workout!.before, ifChange: row.change },
    ];
    for (const { kind, id, before, ifChange } of rest) {
      // `holdsAgain` has these
      if (kind === "hold" || kind === "snapshot") continue;
      const now = await store.row(kind, id);
      if (now?.change === ifChange + 1) {
        changes.push({ kind, id, value: before, ifChange: now.change });
      }
    }
    const holds = (await holdsAgain(store, removed)).filter((s) => s !== null);
    changes.push(...holds.map(({ before: _, ...change }) => change));
    if (await written(store, changes)) return;
  }
  throw new Error("The workout could not be brought back");
}

/** `inTurn` keeps it apart from every other change of workouts and marks. */
export function takeBack(store: LocalStore, inTurn: Turn) {
  /** For a second tap. */
  const undos = new Map<string, Undo>();

  return async (id: string, running: Running | null): Promise<Undo> => {
    for (let tries = 0; tries < TRIES; tries++) {
      const removed = await removal(store, id, running);
      if (!removed) return undos.get(id) ?? { undo: async () => {} };
      const changes = removed.steps.map(({ before: _, ...change }) => change);
      if (!(await written(store, changes))) continue;
      const undo = { undo: () => inTurn(() => putBack(store, removed)) };
      undos.set(id, undo);
      return undo;
    }
    throw new Error("The workout could not be deleted");
  };
}
