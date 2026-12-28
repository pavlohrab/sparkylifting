import type { Routine } from "../core/routineTypes";
import type { RoutineServices } from "./routinesTypes";

export function mockRoutines(
  start: { routines?: Routine[]; draft?: Routine } = {},
): RoutineServices {
  const routines = new Map(
    structuredClone(start.routines)?.map((routine) => [routine.id, routine]),
  );
  let draft = structuredClone(start.draft ?? null);
  return {
    list: async () =>
      structuredClone([...routines.values()]).sort((a, b) => a.name.localeCompare(b.name)),
    save: async (routine) => {
      if (routine.sport !== "lift") throw new Error(`Could not save a ${routine.sport} routine`);
      routines.set(routine.id, structuredClone(routine));
      if (draft?.id === routine.id) draft = null;
    },
    remove: async (id) => {
      const old = routines.get(id);
      routines.delete(id);
      return {
        undo: async () => {
          if (old && !routines.has(id)) routines.set(id, old);
        },
      };
    },
    draft: async () => structuredClone(draft),
    keepDraft: async (routine) => {
      draft = structuredClone(routine);
    },
  };
}
