import { byId } from "../catalog/types";
import type { OwnExercise } from "../core/routineTypes";
import { isEmptyName, type ExerciseServices } from "./exercisesTypes";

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
      if (isEmptyName(name)) throw new Error("An exercise needs a name");
      let number = own.length + 1;
      while (own.some((one) => one.id === `own-${number}`)) number += 1;
      const id = `own-${number}`;
      const muscles = { main: [muscle], helping: [] };
      own.push({ id, name: name.trim(), muscles, equipment: [...equipment], metric });
      return id;
    },
    own: async () => structuredClone(own).sort((a, b) => a.name.localeCompare(b.name)),
    muscles: async (key) => {
      const known = byId(key);
      if (known) return { main: [...known.primary], helping: [...known.secondary] };
      return structuredClone(own.find((one) => one.id === key)?.muscles ?? null);
    },
  };
}
