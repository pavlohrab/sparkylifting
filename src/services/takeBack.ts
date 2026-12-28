/**
 * Takes a finished workout back. The workout and its snapshot go in one write, and for the newest
 * one, what its finish changed goes back in the same write. Whenever it isn't clear that a mark
 * comes only from this workout, it stays.
 */
import { momentOf, musclesOf } from "../core/body";
import type { Mark } from "../core/body";
import type { Muscle } from "../catalog/types";
import { hadPain } from "../core/painCap";
import { isPool } from "../core/routineTypes";
import type { Routine } from "../core/routineTypes";
import { bySnapshotAge, isSnapshot, newestSnapshot } from "../core/snapshot";
import type { FinishSnapshot } from "../core/snapshot";
import type { Hold } from "../core/targets";
import type { TodayChoice } from "../core/week";
import type { WorkoutRecord } from "../core/workoutTypes";
import { sameSets } from "../core/history";
import { toTarget } from "./finishRecord";
import { written } from "./livePlan";
import type { Change, Kind, LocalStore } from "./store/storeTypes";
import { isRepeat, isWorkout } from "./workoutRow";
import type { Running } from "./workoutTypes";

type Undo = { undo(): Promise<void> };
type Turn = <T>(work: () => Promise<T>) => Promise<T>;
/** A change, with what the row had before it. */
export type Step = Change & { ifChange: number; before: unknown };

const CHOICE = { kind: "setting", id: "choice-today" } as const;
const TRIES = 3;

/** The row of the snapshot, for the write of the finish. `writes` are those of the holds. */
export async function snapshotRow(
  store: LocalStore,
  { id, finishedAt }: WorkoutRecord,
  writes: Change[],
  { opened, closed }: { opened: Mark[]; closed: Mark[] },
): Promise<Change> {
  const holds: FinishSnapshot["holds"] = {};
  for (const write of writes) {
    if (write.kind !== "hold") continue;
    const old = await store.get<unknown>("hold", write.id);
    holds[write.id] = isRepeat(old) ? old : null;
  }
  const value: FinishSnapshot = {
    ...{ sessionId: id, finishedAt, holds },
    marks: { opened: opened.map((m) => m.id), closed: closed.map((m) => m.id) },
    choice: await store.get<TodayChoice>(CHOICE.kind, CHOICE.id),
    // A swim that can be finished will have its own
    parts: null,
  };
  return { kind: "snapshot", id, value, ifChange: 0 };
}

/** `null` when the row already has this value. */
async function step(
  store: LocalStore,
  kind: Kind,
  id: string,
  value: unknown,
): Promise<Step | null> {
  const row = await store.row(kind, id);
  const before = row?.value ?? null;
  if (JSON.stringify(before) === JSON.stringify(value)) return null;
  return { kind, id, value, ifChange: row?.change ?? 0, before };
}

/**
 * The marks as they were before the finish. `running` is the workout that goes on. A pain stays
 * from the next day on, because Train asks about it then and "Yes, still" changes no mark.
 */
async function marksBack(
  store: LocalStore,
  snapshot: FinishSnapshot,
  running: Running | null,
): Promise<(Step | null)[]> {
  const { sessionId, finishedAt, marks } = snapshot;
  // A pain that was said later opens no second mark, and its record doesn't know where it was
  const later = [
    ...(await store.list<unknown>("workout")),
    ...(await store.list<unknown>("lost-pain")),
  ].some(
    (w) =>
      isWorkout(w) &&
      w.id !== sessionId &&
      Date.parse(w.finishedAt) > Date.parse(finishedAt) &&
      hadPain(w),
  );
  const stillHurts = new Set<Muscle>(
    (running?.hurt ?? []).flatMap(({ area, areasBefore = [] }) =>
      [area, ...areasBefore].flatMap(musclesOf),
    ),
  );
  const today = momentOf(new Date()).day;
  const all = await store.list<Mark>("mark");
  const gone = all.filter(
    (mark) =>
      marks.opened.includes(mark.id) &&
      mark.to === null &&
      mark.from.at === finishedAt &&
      mark.from.day === today &&
      !later &&
      !stillHurts.has(mark.muscle),
  );
  const open = all.filter((mark) => mark.to === null && !gone.includes(mark));
  const reopened = all.filter(
    (mark) =>
      marks.closed.includes(mark.id) &&
      mark.to?.at === finishedAt &&
      !open.some(({ muscle }) => muscle === mark.muscle),
  );
  return Promise.all([
    ...gone.map(({ id }) => step(store, "mark", id, null)),
    ...reopened.map((mark) => step(store, "mark", mark.id, { ...mark, to: null })),
  ]);
}

/** Everything that the finish of the newest workout changed. */
async function allBack(
  store: LocalStore,
  snapshot: FinishSnapshot,
  running: Running | null,
): Promise<(Step | null)[]> {
  const { holds, choice, parts } = snapshot;
  const steps = await Promise.all([
    ...Object.entries(holds).map(([key, value]) => step(store, "hold", key, value)),
    step(store, CHOICE.kind, CHOICE.id, choice),
  ]);
  const routine = parts && (await store.get<Routine>("routine", parts.routineId));
  if (parts && isPool(routine)) {
    steps.push(await step(store, "routine", routine.id, { ...routine, parts: parts.parts }));
  }
  return [...steps, ...(await marksBack(store, snapshot, running))];
}

/**
 * For an older workout. A later snapshot can have the hold that the old one wrote, and taking the
 * later workout back would bring it back. It gets the hold from before the old one instead.
 */
async function passOn(
  store: LocalStore,
  all: FinishSnapshot[],
  old: FinishSnapshot,
): Promise<(Step | null)[]> {
  const later = all.filter((s) => s !== old && bySnapshotAge(s, old) > 0).sort(bySnapshotAge);
  const changed = new Map<string, FinishSnapshot>();
  for (const [key, value] of Object.entries(old.holds)) {
    const next = later.find((s) => Object.hasOwn(s.holds, key));
    if (!next) continue;
    const now = changed.get(next.sessionId) ?? next;
    changed.set(next.sessionId, { ...now, holds: { ...now.holds, [key]: value } });
  }
  return Promise.all([...changed.values()].map((s) => step(store, "snapshot", s.sessionId, s)));
}

/** Also for a workout without a snapshot, such as an imported one. `null` when it isn't there. */
async function removal(
  store: LocalStore,
  id: string,
  running: Running | null,
): Promise<Step[] | null> {
  const workout = await step(store, "workout", id, null);
  if (!workout) return null;
  const all = (await store.list<unknown>("snapshot")).filter(isSnapshot);
  const own = all.find((s) => s.sessionId === id);
  if (!own) return [workout];
  const isNewest = newestSnapshot(all) === own;
  const rest = isNewest ? await allBack(store, own, running) : await passOn(store, all, own);
  // The workout is first, because `written` looks at the first one after a write that threw
  return [workout, await step(store, "snapshot", id, null), ...rest].filter((s) => s !== null);
}

/**
 * The exercises that were done in a workout that was finished here after the one of `old`. What it
 * left to repeat counts, also when it left nothing and so wrote no row.
 */
async function doneSince(store: LocalStore, old: unknown): Promise<Set<string>> {
  if (!isSnapshot(old)) return new Set();
  const later = (await store.list<unknown>("snapshot"))
    .filter(isSnapshot)
    .filter((s) => bySnapshotAge(s, old) > 0);
  const workouts = await Promise.all(later.map((s) => store.get("workout", s.sessionId)));
  return new Set(
    workouts
      .filter(isWorkout)
      .flatMap(({ exercises }) => exercises.filter(({ sets }) => sets.length > 0))
      .map(({ key }) => key),
  );
}

/** Writes each old value again, where nothing has changed it since. */
async function putBack(store: LocalStore, [workout, ...rest]: Step[]): Promise<void> {
  for (let tries = 0; tries < TRIES; tries++) {
    const row = await store.row("workout", workout!.id);
    // Undone before
    if (!row?.deleted) return;
    const changes: Change[] = [
      { kind: "workout", id: row.id, value: workout!.before, ifChange: row.change },
    ];
    const done = await doneSince(store, rest.find((s) => s.kind === "snapshot")?.before);
    for (const { kind, id, before, ifChange } of rest) {
      if (kind === "hold" && done.has(id)) continue;
      const now = await store.row(kind, id);
      if (now?.change === ifChange + 1) {
        changes.push({ kind, id, value: before, ifChange: now.change });
      }
    }
    if (await written(store, changes)) return;
  }
  throw new Error("The workout could not be brought back");
}

/**
 * A repeat that the finish of `before` left has its sets, so it follows their correction to `after`.
 * A later finish has it as its old value, and otherwise it is in the row.
 */
export async function repeatFollows(
  store: LocalStore,
  before: WorkoutRecord,
  after: WorkoutRecord,
): Promise<Step[]> {
  const all = (await store.list<unknown>("snapshot")).filter(isSnapshot);
  const own = all.find((s) => s.sessionId === before.id);
  if (!own) return [];
  const later = all.filter((s) => s !== own && bySnapshotAge(s, own) > 0).sort(bySnapshotAge);
  const changed = new Map<string, FinishSnapshot>();
  const steps: (Step | null)[] = [];
  const workingSetsOf = ({ exercises }: WorkoutRecord, key: string) =>
    exercises
      .filter((e) => e.key === key)
      .map(({ sets }) => sets.filter((set) => !set.warmup).map(toTarget))
      .findLast((sets) => sets.length > 0) ?? [];
  for (const key of new Set(before.exercises.map((e) => e.key))) {
    if (!Object.hasOwn(own.holds, key)) continue;
    const done = workingSetsOf(after, key);
    if (JSON.stringify(done) === JSON.stringify(workingSetsOf(before, key))) continue;
    const next = later.find((s) => Object.hasOwn(s.holds, key));
    const left = next ? next.holds[key] : await store.get<unknown>("hold", key);
    if (!isRepeat(left)) continue;
    // Without a set there is nothing to repeat, and what was there before this finish is back
    const to: Hold | null = done.length
      ? { sets: sameSets(done, Math.max(left.sets.length, done.length)), reason: "repeat" }
      : (own.holds[key] ?? null);
    if (!next) {
      steps.push(await step(store, "hold", key, to));
      continue;
    }
    const now = changed.get(next.sessionId) ?? next;
    changed.set(next.sessionId, { ...now, holds: { ...now.holds, [key]: to } });
  }
  for (const s of changed.values()) steps.push(await step(store, "snapshot", s.sessionId, s));
  return steps.filter((s) => s !== null);
}

/** `inTurn` keeps it apart from every other change of workouts and marks. */
export function takeBack(store: LocalStore, inTurn: Turn) {
  /** For a second tap. */
  const undos = new Map<string, Undo>();

  return async (id: string, running: Running | null): Promise<Undo> => {
    for (let tries = 0; tries < TRIES; tries++) {
      const steps = await removal(store, id, running);
      if (!steps) return undos.get(id) ?? { undo: async () => {} };
      const changes = steps.map(({ before: _, ...change }) => change);
      if (!(await written(store, changes))) continue;
      const undo = { undo: () => inTurn(() => putBack(store, steps)) };
      undos.set(id, undo);
      return undo;
    }
    throw new Error("The workout could not be deleted");
  };
}
