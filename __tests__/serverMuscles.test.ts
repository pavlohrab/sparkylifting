import type { Muscle } from "../src/catalog/types";
import { MUSCLES } from "../src/catalog/types";
import {
  CANONICAL_MUSCLES,
  fromServerMuscles,
  toOwn,
  toServerMuscles,
} from "../src/core/serverMuscles";
import {
  createPresetSessionRequestSchema,
  toServerExercise,
  workoutPlanTemplateSchema,
  workoutPresetCreateRequestSchema,
  workoutPresetSchema,
} from "../src/sync/serverTypes";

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

test("the server's equipment becomes ours", () => {
  const equipmentOf = (equipment: string[]) =>
    toOwn(toServerExercise({ ...row, equipment }), "new-id").equipment;
  expect(equipmentOf(["kettlebells", "cable", "bands", "e-z curl bar"])).toEqual([
    "kettlebell",
    "cable-machine",
    "resistance-band",
    "ez-bar",
  ]);
  expect(equipmentOf(["body only"])).toEqual([]);
  expect(equipmentOf(["smith-machine", "other"])).toEqual(["smith-machine", "other"]);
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

test("a plan has numbers as ids, as the server sends them", () => {
  const plan = {
    id: 5,
    user_id: "user",
    plan_name: "Push Pull",
    start_date: "2026-01-05",
    end_date: null,
    is_active: true,
    schedule_type: "sequential",
    assignments: [
      {
        id: 8,
        day_of_week: null,
        session_index: 1,
        sort_order: 0,
        workout_preset_id: 3,
        exercise_id: null,
        sets: [],
      },
    ],
  };
  expect(workoutPlanTemplateSchema.parse(plan)).toEqual(plan);
});

test("a preset needs room between the two ends of its reps", () => {
  const passes = (rep_range_min: number, rep_goal: number) =>
    workoutPresetCreateRequestSchema.safeParse({
      name: "Push",
      exercises: [
        { exercise_id: "a", progression_mode: "double_progression", rep_range_min, rep_goal },
      ],
    }).success;
  expect(passes(8, 12)).toBe(true);
  expect(passes(5, 5)).toBe(false);
});

test("a workout needs an exercise, and a name when it has no preset", () => {
  const passes = (change: object) =>
    createPresetSessionRequestSchema.safeParse({
      entry_date: "2026-01-05",
      name: "Push",
      exercises: [{ exercise_id: "00000000-0000-4000-8000-00000000000b" }],
      ...change,
    }).success;
  expect(passes({})).toBe(true);
  expect(passes({ exercises: [] })).toBe(false);
  expect(passes({ exercises: [], workout_preset_id: 3 })).toBe(false);
  expect(passes({ exercises: undefined, workout_preset_id: 3 })).toBe(true);
  expect(passes({ name: " " })).toBe(false);
  expect(passes({ name: null, workout_preset_id: 3 })).toBe(true);
});
