import type { Routine } from "../core/routineTypes";
import type { RoutineServices } from "./routinesTypes";

export function mockRoutines(
  start: { routines?: Routine[]; drafts?: Routine[] } = {},
): RoutineServices {
  const routines = new Map(
    structuredClone(start.routines)?.map((routine) => [routine.id, routine]),
  );
  // The newest first
  let drafts = structuredClone(start.drafts ?? []);
  const without = (id: string) => drafts.filter((draft) => draft.id !== id);
  return {
    list: async () =>
      structuredClone([...routines.values()]).sort((a, b) => a.name.localeCompare(b.name)),
    save: async (routine) => {
      if (routine.sport !== "lift") throw new Error(`Could not save a ${routine.sport} routine`);
      routines.set(routine.id, structuredClone(routine));
      drafts = without(routine.id);
    },
    remove: async (id) => {
      const old = routines.get(id);
      if (!old) return { undo: async () => {} };
      routines.delete(id);
      const before = drafts;
      drafts = without(id);
      return {
        undo: async () => {
          if (routines.has(id)) return;
          routines.set(id, old);
          if (drafts.some((draft) => draft.id === id)) return;
          const at = before.findIndex((draft) => draft.id === id);
          if (at >= 0) drafts = drafts.toSpliced(at, 0, before[at]!);
        },
      };
    },
    drafts: async () => structuredClone(drafts),
    keepDraft: async (routine) => {
      drafts = [structuredClone(routine), ...without(routine.id)];
    },
    dropDraft: async (id) => {
      drafts = without(id);
    },
  };
}
