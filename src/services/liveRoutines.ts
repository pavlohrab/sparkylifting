import { byId } from "../catalog/types";
import { routineExercise } from "../core/routineTypes";
import type { OwnExercise, Routine, RoutineExercise } from "../core/routineTypes";
import type { RoutineServices } from "./routinesTypes";
import type { Change, Kind, LocalStore } from "./store/storeTypes";

const DRAFT = { kind: "setting", id: "draft" } as const;

export function liveRoutines(store: LocalStore): RoutineServices {
  let last: Promise<unknown> = Promise.resolve();
  /** One after another, so a draft that is still being written can't come after its save. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = last.then(work);
    last = run.catch(() => {});
    return run;
  }

  /** Makes the changes again when one of the rows has changed since they were made. */
  async function writeFitting(make: () => Promise<Change[]>): Promise<void> {
    while (!(await store.write(await make())));
  }

  /** The new value of a row. An old one that can't be read is copied first. */
  async function replacing(kind: Kind, id: string, value: Routine | null): Promise<Change[]> {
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
    const found =
      (catalogId !== null && byId(catalogId)) ||
      (ownId !== null && (await store.get<OwnExercise>("own-exercise", ownId)));
    return found ? { ...exercise, muscles: routineExercise(found).muscles } : exercise;
  }

  async function withMuscles(routine: Routine): Promise<Routine> {
    if (routine.sport !== "lift") return routine;
    return { ...routine, exercises: await Promise.all(routine.exercises.map(musclesNow)) };
  }

  return {
    list: async () => {
      const routines = await Promise.all((await store.list<Routine>("routine")).map(withMuscles));
      return routines.sort((a, b) => a.name.localeCompare(b.name));
    },
    save: async (routine) => {
      if (routine.sport !== "lift") throw new Error(`Could not save a ${routine.sport} routine`);
      await inTurn(() =>
        writeFitting(async () => {
          const changes = await replacing("routine", routine.id, routine);
          const draft = await store.get<Routine>(DRAFT.kind, DRAFT.id);
          return draft?.id === routine.id ? [...changes, { ...DRAFT, value: null }] : changes;
        }),
      );
    },
    remove: (id) =>
      inTurn(async () => {
        const row = { kind: "routine", id } as const;
        let old = await store.row("routine", id);
        while (old && !old.deleted) {
          const { value, change } = old;
          if (await store.write([{ ...row, value: null, ifChange: change }])) {
            // Without a newer one in its place
            const back = { ...row, value, ifChange: change + 1 };
            return { undo: () => inTurn(async () => void (await store.write([back]))) };
          }
          old = await store.row("routine", id);
        }
        return { undo: async () => {} };
      }),
    draft: async () => {
      const draft = await store.get<Routine>(DRAFT.kind, DRAFT.id);
      return draft && withMuscles(draft);
    },
    keepDraft: (routine) =>
      inTurn(() => writeFitting(() => replacing(DRAFT.kind, DRAFT.id, routine))),
  };
}
