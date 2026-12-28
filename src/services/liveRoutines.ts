import { byId } from "../catalog/types";
import { routineExercise } from "../core/routineTypes";
import type {
  AnyRoutine,
  CardioRoutine,
  OwnExercise,
  Routine,
  RoutineExercise,
} from "../core/routineTypes";
import { addLog } from "../log";
import { planWithout, written } from "./livePlan";
import type { RoutineServices } from "./routinesTypes";
import type { Change, Kind, LocalStore } from "./store/storeTypes";

/** A row has no time of its own, so `at` says when the draft was kept. */
export type Draft<R extends AnyRoutine = Routine> = { at: number; routine: R };

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

const ROWS = { routine: "routine", draft: "draft" } as const;
const CARDIO_ROWS = { routine: "cardio-routine", draft: "cardio-draft" } as const;

/** The same ways as for the others, in rows of their own. */
export const cardioRoutines = (store: LocalStore) =>
  liveRoutines<CardioRoutine>(store, CARDIO_ROWS);

export function liveRoutines<R extends AnyRoutine = Routine>(
  store: LocalStore,
  kinds: typeof ROWS | typeof CARDIO_ROWS = ROWS,
): RoutineServices<R> {
  const listeners = new Set<() => void>();

  /** One after another, so a draft that is still being written can't come after its save. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
    lastWrites.set(
      store,
      run.then(
        () => listeners.forEach((listener) => listener()),
        () => {},
      ),
    );
    return run;
  }

  /** Makes the changes again when one of the rows has changed since they were made. */
  async function writeFitting(make: () => Promise<Change[]>): Promise<void> {
    while (!(await store.write(await make())));
  }

  /** The new value of a row. An old one that can't be read is copied first. */
  async function replacing(kind: Kind, id: string, value: R | Draft<R> | null): Promise<Change[]> {
    // `unreadable` reads the whole file, so only when it can matter
    if (await store.row(kind, id)) return [{ kind, id, value }];
    const old = (await store.unreadable()).find(
      (each) => each.kind === kind && each.id === id && !each.link,
    );
    if (!old) return [{ kind, id, value }];
    return [
      { kind: "snapshot", id: `unreadable-${kind}-${id}-${old.change}`, value: old },
      { kind, id, value, ifChange: old.change },
    ];
  }

  async function asNow(exercise: RoutineExercise): Promise<RoutineExercise> {
    const { catalogId, ownId } = exercise;
    try {
      const found =
        (catalogId !== null && byId(catalogId)) ||
        (ownId !== null && (await store.get<OwnExercise>("own-exercise", ownId)));
      if (!found) return exercise;
      const now = routineExercise(found);
      const { muscles, timed, stepKg } = now;
      if (!("metric" in found)) return { ...exercise, muscles };
      // An own exercise can be changed after it was put here
      const same = { ...exercise, name: found.name ?? exercise.name, muscles };
      const newCount = timed !== exercise.timed;
      if (!newCount && !stepKg === !exercise.stepKg) return same;
      const range = newCount ? { repsMin: now.repsMin, repsMax: now.repsMax } : {};
      return { ...same, ...range, timed, stepKg };
    } catch {
      addLog(`[Lifting] Could not read own-exercise ${ownId}`, "ERROR");
      return exercise;
    }
  }

  async function withMuscles(routine: R): Promise<R> {
    if (routine.sport !== "lift") return routine;
    return { ...routine, exercises: await Promise.all(routine.exercises.map(asNow)) };
  }

  /** Empty for a broken routine, so that it doesn't hide the others. */
  async function readable(routine: R): Promise<R[]> {
    try {
      if (typeof routine.name !== "string") throw new Error("no name");
      return [await withMuscles(routine)];
    } catch {
      addLog(`[Lifting] Could not read routine ${routine?.id}`, "ERROR");
      return [];
    }
  }

  /** Empty for a broken draft, as above. */
  async function readableDraft(draft: Draft<R>): Promise<Draft<R>[]> {
    try {
      const { at, routine } = draft;
      if (typeof at !== "number" || typeof routine.name !== "string") throw new Error("broken");
      return [{ at, routine: await withMuscles(routine) }];
    } catch {
      const id = draft?.routine?.id;
      addLog(`[Lifting] Could not read ${id ? `the draft of routine ${id}` : "a draft"}`, "ERROR");
      return [];
    }
  }

  /** The draft of this routine, if there is one that can be read. */
  async function draftRow(id: string) {
    const row = await store.row(kinds.draft, id);
    return row && !row.deleted ? row : null;
  }

  return {
    list: async () => {
      const routines = await Promise.all((await store.list<R>(kinds.routine)).map(readable));
      return routines.flat().sort((a, b) => a.name.localeCompare(b.name));
    },
    save: async (routine) => {
      // As it is now, because the caller may go on changing it
      const value = structuredClone(routine);
      await inTurn(() =>
        writeFitting(async () => {
          const changes = await replacing(kinds.routine, value.id, value);
          const draft = await draftRow(value.id);
          return draft ? [...changes, { kind: kinds.draft, id: value.id, value: null }] : changes;
        }),
      );
    },
    remove: (id) =>
      inTurn(async () => {
        let old = await store.row(kinds.routine, id);
        while (old && !old.deleted) {
          const { value, change } = old;
          const draft = await draftRow(id);
          const plan = await planWithout(store, id);
          const gone: Change[] = [{ kind: kinds.routine, id, value: null, ifChange: change }];
          if (draft) gone.push({ kind: kinds.draft, id, value: null, ifChange: draft.change });
          if (await written(store, [...gone, ...plan.changes])) {
            const undo = async () => {
              // Each without a newer one in its place
              while ((await store.row(kinds.routine, id))?.change === change + 1) {
                const back: Change[] = [{ kind: kinds.routine, id, value, ifChange: change + 1 }];
                const gap = draft && (await store.row(kinds.draft, id));
                if (draft && gap?.change === draft.change + 1) {
                  back.push({ kind: kinds.draft, id, value: draft.value, ifChange: gap.change });
                }
                if (await written(store, [...back, ...(await plan.back())])) return;
              }
            };
            return { undo: () => inTurn(undo) };
          }
          old = await store.row(kinds.routine, id);
        }
        return { undo: async () => {} };
      }),
    drafts: async () => {
      const drafts = await Promise.all(
        (await store.list<Draft<R>>(kinds.draft)).map(readableDraft),
      );
      return drafts
        .flat()
        .sort((a, b) => b.at - a.at)
        .map(({ routine }) => routine);
    },
    keepDraft: async (routine) => {
      const value = { at: Date.now(), routine: structuredClone(routine) };
      await inTurn(() => writeFitting(() => replacing(kinds.draft, value.routine.id, value)));
    },
    dropDraft: (id) => inTurn(() => writeFitting(() => replacing(kinds.draft, id, null))),
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
