import { readHevy } from "../src/core/hevyCsv";
import { planHevy } from "../src/core/hevyImport";
import { matchServer } from "../src/core/match";
import { HEADER, hevyCsv, type HevyRow } from "./helpers/hevyFile";

jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${Math.random()}` }));

const plan = (...rows: HevyRow[]) => {
  const read = readHevy(hevyCsv(...rows));
  if ("problem" in read) throw new Error(read.problem);
  return planHevy(read.workouts, { workouts: [], own: [], routines: [] });
};

test.each(["Morning workout ☀️", "Evening workout 🌙", "🌅 Midday Workout", "Workout"])(
  "the routine of %s is off, because Hevy names it so",
  (title) => {
    const { routines } = plan({ title }, { title, start: "20 Dec 2026, 10:00" });
    expect(routines.map(({ on }) => on)).toEqual([false]);
  },
);

test("a drop set is no set of the routine", () => {
  const { made } = plan({ set: 0 }, { set: 1 }, { set: 2, type: "dropset", kg: 20, reps: 15 });
  expect(made[0]!.exercises[0]).toMatchObject({ sets: 2, repsMin: 8, repsMax: 8 });
});

test("another file with one quote is no export of Hevy, not a cut one", () => {
  expect(readHevy('%PDF-1.4\n"')).toEqual({ problem: "This isn't a workout export from Hevy." });
  expect(readHevy(`${HEADER}\n"Push day`)).toEqual({
    problem: "This file is cut off. Export it from Hevy again.",
  });
});

test.each([
  ["Ab Wheel", "ab-wheel-rollout"],
  ["Back Extension (Weighted Hyperextension)", "weighted-back-extension"],
  ["Cable Twist (Down to up)", "cable-low-to-high-woodchop"],
  ["Cable Twist (Up to down)", "cable-high-to-low-woodchop"],
  ["Chest Dip (Weighted)", "weighted-chest-dip"],
  ["Chest Supported Incline Row (Dumbbell)", "dumbbell-incline-row"],
  ["Chest to Bar", "chest-to-bar-pull-up"],
  ["Chin Up (Assisted)", "assisted-chin-up"],
  ["Chin Up (Weighted)", "weighted-chin-up"],
  ["Clean", "barbell-clean"],
  ["Clean and Press", "barbell-clean-and-press"],
  ["Concentration Curl", "dumbbell-concentration-curl"],
  ["Crunch (Weighted)", "weighted-crunch"],
  ["Drag Curl", "barbell-drag-curl"],
  ["Dumbbell Step Up", "dumbbell-step-up"],
  ["Incline Chest Fly (Dumbbell)", "dumbbell-incline-fly"],
  ["Knee Raise Parallel Bars", "captains-chair-knee-raise"],
  ["L-Sit Hold", "l-sit"],
  ["Leg Raise Parallel Bars", "parallel-bar-leg-raise"],
  ["Overhead Press (Smith Machine)", "smith-machine-standing-shoulder-press"],
  ["Pike Pushup", "pike-push-up"],
  ["Pull Up (Band)", "band-assisted-pull-up"],
  ["Pull Up (Weighted)", "weighted-pull-up"],
  ["Push Press", "barbell-push-press"],
  ["Rear Delt Reverse Fly (Dumbbell)", "dumbbell-reverse-fly"],
  ["Russian Twist (Weighted)", "weighted-russian-twist"],
  ["Seated Overhead Press (Dumbbell)", "dumbbell-seated-shoulder-press"],
  ["Seated Shoulder Press (Machine)", "machine-shoulder-press"],
  ["Single Arm Lat Pulldown", "cable-single-arm-lat-pulldown"],
  ["Single Leg Romanian Deadlift (Dumbbell)", "dumbbell-single-leg-deadlift"],
  ["Sissy Squat (Weighted)", "weighted-sissy-squat"],
  ["Snatch", "barbell-snatch"],
  ["Stair Machine (Floors)", "stair-climber"],
  ["Standing Cable Glute Kickbacks", "cable-glute-kickback"],
  ["Straight Arm Lat Pulldown (Cable)", "cable-straight-arm-pulldown"],
  ["Triceps Dip (Assisted)", "assisted-triceps-dip"],
])("Hevy's %s is our %s", (name, id) => {
  const found = matchServer({
    id: "",
    name,
    source: "Hevy",
    source_id: null,
    category: null,
    modality: null,
    health_activity_type: null,
    equipment: [],
    primary_muscles: [],
    secondary_muscles: [],
    instructions: [],
  });
  expect(found?.id).toBe(id);
});
