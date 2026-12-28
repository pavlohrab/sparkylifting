import type { Muscle } from "../src/catalog/types";
import { MUSCLES } from "../src/catalog/types";
import {
  CANONICAL_MUSCLES,
  fromServerMuscles,
  toOwn,
  toServerMuscles,
} from "../src/core/serverMuscles";
import { toServerExercise, workoutPresetSchema } from "../src/sync/serverTypes";

const row = {
  id: 7,
  name: "Wall Sit",
  source: "sparkylifting",
  source_id: "wall-sit",
  category: "strength",
  modality: "duration",
  health_activity_type: null,
  equipment: ["dumbbell"],
  primary_muscles: ["quadriceps"],
  secondary_muscles: ["glutes"],
  instructions: ["Sit."],
};

test("our muscles go with the server's names, each once", () => {
  expect(toServerMuscles(["front-delts", "side-delts", "quads"])).toEqual([
    "shoulders",
    "quadriceps",
  ]);
});

test("the server's names come back as our muscles", () => {
  expect(fromServerMuscles(["shoulders", "quadriceps"])).toEqual([
    "front-delts",
    "side-delts",
    "rear-delts",
    "quads",
  ]);
});

test("every name of the 17 and every muscle of ours has a partner", () => {
  expect(CANONICAL_MUSCLES).toHaveLength(17);
  for (const name of CANONICAL_MUSCLES) expect(fromServerMuscles([name])).not.toEqual([]);
  for (const muscle of MUSCLES) {
    const names = toServerMuscles([muscle as Muscle]);
    expect(names).toHaveLength(1);
    expect(CANONICAL_MUSCLES).toContain(names[0]);
  }
});

test("an exercise of the server becomes an own one", () => {
  expect(toOwn(toServerExercise(row), "new-id").metric).toBe("duration");
  const bare = toServerExercise({ ...row, primary_muscles: [], secondary_muscles: [] });
  expect(toOwn(bare, "new-id")).toMatchObject({ id: "new-id", muscles: null });
});

test("a row with JSON text gives the same lists as one with arrays", () => {
  const text = toServerExercise({
    ...row,
    equipment: JSON.stringify(row.equipment),
    primary_muscles: JSON.stringify(row.primary_muscles),
    secondary_muscles: JSON.stringify(row.secondary_muscles),
    instructions: JSON.stringify(row.instructions),
  });
  expect(text).toEqual(toServerExercise(row));
  expect(text).toEqual({ ...row, id: "7" });
});

test("a preset keeps a field that we don't name", () => {
  const preset = {
    id: 1,
    user_id: "user",
    name: "Push",
    description: null,
    is_public: false,
    workout_format: "standard",
    exercises: [],
    a_new_field: 3,
  };
  expect(workoutPresetSchema.parse(preset)).toEqual(preset);
});
