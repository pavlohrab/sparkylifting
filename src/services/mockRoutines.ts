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
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  const without = (id: string) => drafts.filter((draft) => draft.id !== id);
  return {
    list: async () =>
      structuredClone([...routines.values()]).sort((a, b) => a.name.localeCompare(b.name)),
    save: async (routine) => {
      if (routine.sport !== "lift") throw new Error(`Could not save a ${routine.sport} routine`);
      routines.set(routine.id, structuredClone(routine));
      drafts = without(routine.id);
      changed();
    },
    remove: async (id) => {
      const old = routines.get(id);
      if (!old) return { undo: async () => {} };
      routines.delete(id);
      const before = drafts;
      drafts = without(id);
      changed();
      return {
        undo: async () => {
          if (routines.has(id)) return;
          routines.set(id, old);
          const at = before.findIndex((draft) => draft.id === id);
          const isNew = drafts.some((draft) => draft.id === id);
          if (at >= 0 && !isNew) drafts = drafts.toSpliced(at, 0, before[at]!);
          changed();
        },
      };
    },
    drafts: async () => structuredClone(drafts),
    keepDraft: async (routine) => {
      drafts = [structuredClone(routine), ...without(routine.id)];
      changed();
    },
    dropDraft: async (id) => {
      drafts = without(id);
      changed();
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
