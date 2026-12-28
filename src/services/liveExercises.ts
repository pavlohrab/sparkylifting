import { byId } from "../catalog/types";
import type { OwnExercise } from "../core/routineTypes";
import { newUuid } from "../newUuid";
import type { ExerciseServices } from "./exercisesTypes";
import type { Change, LocalStore } from "./store/storeTypes";

export function liveExercises(store: LocalStore): ExerciseServices {
  const favorites = async () => (await store.get<string[]>("setting", "favorites")) ?? [];

  /** False when the row changed since we read it. */
  async function tryFavorite(key: string, on: boolean): Promise<boolean> {
    const row = await store.row("setting", "favorites");
    const lost = row
      ? undefined
      : (await store.unreadable()).find((one) => one.kind === "setting" && one.id === "favorites");
    const others = ((row?.value ?? []) as string[]).filter((one) => one !== key);
    const changes: Change[] = [
      {
        kind: "setting",
        id: "favorites",
        value: on ? [...others, key] : others,
        ifChange: (row ?? lost)?.change ?? 0,
      },
    ];
    if (lost) {
      changes.push({ kind: "snapshot", id: `unreadable-${newUuid()}`, value: lost.text });
    }
    return store.write(changes);
  }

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
    createOwn: async ({ name, muscle, equipment, metric }) => {
      const own: OwnExercise = {
        id: newUuid(),
        name: name.trim(),
        muscles: { main: [muscle], helping: [] },
        equipment: [...equipment],
        metric,
      };
      if (!own.name) throw new Error("An exercise needs a name");
      await store.write([{ kind: "own-exercise", id: own.id, value: own }]);
      return own.id;
    },
    own: async () => {
      const all = await store.list<OwnExercise>("own-exercise");
      return all.sort((a, b) => a.name.localeCompare(b.name));
    },
    muscles: async (key) => {
      const known = byId(key);
      if (known) return { main: [...known.primary], helping: [...known.secondary] };
      return (await store.get<OwnExercise>("own-exercise", key))?.muscles ?? null;
    },
  };
}
