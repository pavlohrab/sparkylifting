import { byId } from "../catalog/types";
import type { OwnExercise } from "../core/routineTypes";
import type { ExerciseServices } from "./exercisesTypes";

export function mockExercises(
  start: { favorites?: string[]; own?: OwnExercise[] } = {},
): ExerciseServices {
  let favorites = start.favorites ?? [];
  const own = [...(start.own ?? [])];
  return {
    favorites: async () => [...favorites],
    setFavorite: async (key, on) => {
      const others = favorites.filter((one) => one !== key);
      favorites = on ? [...others, key] : others;
    },
    createOwn: async ({ name, muscle, equipment, metric }) => {
      if (!name.trim()) throw new Error("An exercise needs a name");
      const id = `own-${own.length + 1}`;
      const muscles = { main: [muscle], helping: [] };
      own.push({ id, name: name.trim(), muscles, equipment: [...equipment], metric });
      return id;
    },
    own: async () => [...own].sort((a, b) => a.name.localeCompare(b.name)),
    muscles: async (key) => {
      const known = byId(key);
      if (known) return { main: [...known.primary], helping: [...known.secondary] };
      return own.find((one) => one.id === key)?.muscles ?? null;
    },
  };
}
