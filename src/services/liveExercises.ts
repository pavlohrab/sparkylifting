import { byId } from "../catalog/types";
import type { OwnExercise } from "../core/routineTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import { isEmptyName, type ExerciseServices, type NewExercise } from "./exercisesTypes";
import type { Change, LocalStore } from "./store/storeTypes";

export function liveExercises(store: LocalStore): ExerciseServices {
  const favorites = async () => {
    const value = await store.get("setting", "favorites");
    return Array.isArray(value) ? (value as string[]) : [];
  };

  /** False when the row changed since we read it. */
  async function tryFavorite(key: string, on: boolean): Promise<boolean> {
    const row = await store.row("setting", "favorites");
    const lost = row
      ? undefined
      : (await store.unreadable()).find((one) => one.kind === "setting" && one.id === "favorites");
    const list = Array.isArray(row?.value) ? (row.value as string[]) : null;
    // What we are about to write over and can't use.
    const old = lost?.text ?? (row && !row.deleted && !list ? JSON.stringify(row.value) : null);
    const others = (list ?? []).filter((one) => one !== key);
    const changes: Change[] = [
      {
        kind: "setting",
        id: "favorites",
        value: on ? [...others, key] : others,
        ifChange: (row ?? lost)?.change ?? 0,
      },
    ];
    if (old !== null) {
      changes.push({ kind: "snapshot", id: `unreadable-${newUuid()}`, value: old });
    }
    return store.write(changes);
  }

  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());

  const ownRow = async (id: string) => {
    const row = await store.row("own-exercise", id);
    return row && !row.deleted ? { value: row.value as OwnExercise, change: row.change } : null;
  };

  const toOwn = (id: string, { name, muscle, equipment, metric }: NewExercise): OwnExercise => {
    const own: OwnExercise = {
      id,
      name: name.trim(),
      muscles: { main: [muscle], helping: [] },
      equipment: [...equipment],
      metric,
    };
    if (isEmptyName(own.name)) throw new Error("An exercise needs a name");
    return own;
  };

  // One tap after the other, so the last one wins.
  let turn: Promise<unknown> = Promise.resolve();

  return {
    favorites,
    setFavorite: (key, on) => {
      const done = turn.then(async () => {
        while (!(await tryFavorite(key, on)));
      });
      turn = done.catch(() => {});
      return done;
    },
    createOwn: async (exercise) => {
      const own = toOwn(newUuid(), exercise);
      await store.write([{ kind: "own-exercise", id: own.id, value: own }]);
      changed();
      return own.id;
    },
    updateOwn: async (id, exercise) => {
      const value = toOwn(id, exercise);
      const ifChange = (await ownRow(id))?.change;
      const change: Change = { kind: "own-exercise", id, value, ifChange };
      if (ifChange === undefined || !(await store.write([change]))) {
        throw new Error(`Own exercise ${id} can't be changed`);
      }
      changed();
    },
    removeOwn: async (id) => {
      const old = await ownRow(id);
      if (!old || old.value.deleted) return { undo: async () => {} };
      const value = { ...old.value, deleted: true };
      if (!(await store.write([{ kind: "own-exercise", id, value, ifChange: old.change }]))) {
        throw new Error(`Own exercise ${id} can't be deleted`);
      }
      changed();
      return {
        // Not over a newer change
        undo: async () => {
          const back = { value: old.value, ifChange: old.change + 1 };
          await store.write([{ kind: "own-exercise", id, ...back }]);
          changed();
        },
      };
    },
    onOwnChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    find: (id) => store.get<OwnExercise>("own-exercise", id),
    own: async () => {
      const all = await store.list<OwnExercise>("own-exercise");
      const named = all.filter((one) => {
        if (one?.deleted) return false;
        if (typeof one?.name === "string") return true;
        addLog(`[Lifting] Left out own exercise ${one?.id}, which has no name`, "ERROR");
        return false;
      });
      return named.sort((a, b) => a.name.localeCompare(b.name));
    },
    muscles: async (key) => {
      const known = byId(key);
      if (known) return { main: [...known.primary], helping: [...known.secondary] };
      return (await store.get<OwnExercise>("own-exercise", key))?.muscles ?? null;
    },
  };
}
