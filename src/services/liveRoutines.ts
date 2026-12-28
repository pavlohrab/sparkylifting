import { byId } from "../catalog/types";
import { routineExercise } from "../core/routineTypes";
import type { OwnExercise, Routine, RoutineExercise } from "../core/routineTypes";
import { addLog } from "../log";
import type { RoutineServices } from "./routinesTypes";
import type { Change, Kind, LocalStore, Row } from "./store/storeTypes";

/** A row has no time of its own, so `at` says when the draft was kept. */
type Draft = { at: number; routine: Routine };

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<LocalStore, Promise<unknown>>();

export function liveRoutines(store: LocalStore): RoutineServices {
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
  async function replacing(
    kind: Kind,
    id: string,
    value: Routine | Draft | null,
  ): Promise<Change[]> {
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

  async function musclesNow(exercise: RoutineExercise): Promise<RoutineExercise> {
    const { catalogId, ownId } = exercise;
    try {
      const found =
        (catalogId !== null && byId(catalogId)) ||
        (ownId !== null && (await store.get<OwnExercise>("own-exercise", ownId)));
      return found ? { ...exercise, muscles: routineExercise(found).muscles } : exercise;
    } catch {
      addLog(`[Lifting] Could not read own-exercise ${ownId}`, "ERROR");
      return exercise;
    }
  }

  async function withMuscles(routine: Routine): Promise<Routine> {
    if (routine.sport !== "lift") return routine;
    return { ...routine, exercises: await Promise.all(routine.exercises.map(musclesNow)) };
  }

  /** Empty for a broken routine, so that it doesn't hide the others. */
  async function readable(routine: Routine): Promise<Routine[]> {
    try {
      if (typeof routine.name !== "string") throw new Error("no name");
      return [await withMuscles(routine)];
    } catch {
      addLog(`[Lifting] Could not read routine ${routine?.id}`, "ERROR");
      return [];
    }
  }

  /** Empty for a broken draft, as above. */
  async function readableDraft(draft: Draft): Promise<Draft[]> {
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
    const row = await store.row("draft", id);
    return row && !row.deleted ? row : null;
  }

  /** Whether the routine is gone, and its draft with it. A write that throws may still be saved. */
  async function removed(id: string, change: number, draft: Row | null): Promise<boolean> {
    const changes: Change[] = [{ kind: "routine", id, value: null, ifChange: change }];
    if (draft) changes.push({ kind: "draft", id, value: null, ifChange: draft.change });
    try {
      return await store.write(changes);
    } catch (error) {
      const now = await store.row("routine", id);
      if (now?.deleted && now.change === change + 1) return true;
      throw error;
    }
  }

  return {
    list: async () => {
      const routines = await Promise.all((await store.list<Routine>("routine")).map(readable));
      return routines.flat().sort((a, b) => a.name.localeCompare(b.name));
    },
    save: async (routine) => {
      if (routine.sport !== "lift") throw new Error(`Could not save a ${routine.sport} routine`);
      // As it is now, because the caller may go on changing it
      const value = structuredClone(routine);
      await inTurn(() =>
        writeFitting(async () => {
          const changes = await replacing("routine", value.id, value);
          const draft = await draftRow(value.id);
          return draft ? [...changes, { kind: "draft", id: value.id, value: null }] : changes;
        }),
      );
    },
    remove: (id) =>
      inTurn(async () => {
        let old = await store.row("routine", id);
        while (old && !old.deleted) {
          const { value, change } = old;
          const draft = await draftRow(id);
          if (await removed(id, change, draft)) {
            // Each without a newer one in its place
            const undo = async () => {
              const back: Change[] = [{ kind: "routine", id, value, ifChange: change + 1 }];
              if (draft && (await store.row("draft", id))?.change === draft.change + 1)
                back.push({ kind: "draft", id, value: draft.value });
              await store.write(back);
            };
            return { undo: () => inTurn(undo) };
          }
          old = await store.row("routine", id);
        }
        return { undo: async () => {} };
      }),
    drafts: async () => {
      const drafts = await Promise.all((await store.list<Draft>("draft")).map(readableDraft));
      return drafts
        .flat()
        .sort((a, b) => b.at - a.at)
        .map(({ routine }) => routine);
    },
    keepDraft: async (routine) => {
      const value = { at: Date.now(), routine: structuredClone(routine) };
      await inTurn(() => writeFitting(() => replacing("draft", value.routine.id, value)));
    },
    dropDraft: (id) => inTurn(() => writeFitting(() => replacing("draft", id, null))),
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
