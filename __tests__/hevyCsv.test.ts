import { readHevy } from "../src/core/hevyCsv";
import { HEADER, hevyCsv, hevyRow } from "./helpers/hevyFile";

const workouts = (text: string) => {
  const read = readHevy(text);
  if ("problem" in read) throw new Error(read.problem);
  return read.workouts;
};
const problem = (text: string) => {
  const read = readHevy(text);
  return "problem" in read ? read.problem : null;
};

test("reads workouts with their local time, sets and supersets", () => {
  const [first, second] = workouts(
    hevyCsv(
      { superset: "0", type: "warmup", kg: 20 },
      { superset: "0", set: 1, rpe: 8.5 },
      { superset: "0", exercise: "Plank", kg: "", reps: "", seconds: 45 },
      { start: "25 Dec 2026, 07:05", title: "Pull day" },
    ),
  );
  expect(first!.title).toBe("Push day");
  expect(first!.start).toEqual(new Date(2026, 11, 27, 10, 5));
  expect(first!.exercises.map((e) => [e.name, e.superset, e.sets.length])).toEqual([
    ["Bench Press (Barbell)", 1, 2],
    ["Plank", 1, 1],
  ]);
  expect(first!.exercises[0]!.sets[1]).toMatchObject({ kg: 40, reps: 8, rpe: 8.5, type: "normal" });
  expect(first!.exercises[1]!.sets[0]).toMatchObject({ kg: 0, reps: null, seconds: 45 });
  expect(second!.title).toBe("Pull day");
});

test("takes commas, quotes and line breaks inside quotes", () => {
  const [w] = workouts(hevyCsv({ title: 'Legs, "heavy"\nand long', notes: "slow,\r\nthen fast" }));
  expect(w!.title).toBe('Legs, "heavy"\nand long');
  expect(w!.exercises).toHaveLength(1);
});

test("turns pounds and miles into kg and meters", () => {
  const header = HEADER.replace("weight_kg", "weight_lbs").replace("distance_km", "distance_miles");
  const [w] = workouts(`${header}\n${hevyRow({ kg: 100, km: 1 })}\n`);
  expect(w!.exercises[0]!.sets[0]).toMatchObject({ kg: 45.36, meters: 1609.34 });
});

test("reads 2,000 workouts", () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({ title: `Day ${i}` }));
  expect(workouts(hevyCsv(...rows))).toHaveLength(2000);
});

test.each([
  ["", "This file is empty."],
  [`${HEADER}\n`, "This file has no workouts."],
  ["date,steps\n1,2\n", "This isn’t a workout export from Hevy."],
  [`${HEADER}\n"Push day","27 Dec`, "This file is cut off. Export it from Hevy again."],
  [
    hevyCsv({ start: "27 Dez 2026, 10:05" }),
    "The dates aren’t in English. Set Hevy to English and export again.",
  ],
  [hevyCsv({}, { set: 1, kg: "heavy" as never }), "Line 3 can’t be read. Export from Hevy again."],
  [hevyCsv({ start: "31 Feb 2026, 12:00" }), "Line 2 can’t be read. Export from Hevy again."],
])("says what is wrong with %j", (text, said) => {
  expect(problem(text)).toBe(said);
});
