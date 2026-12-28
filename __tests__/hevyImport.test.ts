import { byId } from "../src/catalog/types";
import { readHevy } from "../src/core/hevyCsv";
import { liftDays } from "../src/core/painCap";
import { wayBack } from "../src/core/wayBack";
import type { OwnExercise, Routine } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveHevy } from "../src/services/liveHevy";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { hevyCsv, type HevyRow } from "./helpers/hevyFile";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${++mockIds}` }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

const DAY: HevyRow[] = [
  { type: "warmup", kg: 20 },
  { set: 1, kg: 40, reps: 8 },
  { set: 2, kg: 42.5, reps: 6 },
  { exercise: "Zorb Press", kg: 10, reps: 12 },
  { exercise: "Rowing Machine", kg: "", reps: "", km: 1.2, seconds: 300 },
  { start: "20 Dec 2026, 10:00", set: 0 },
  { start: "18 Dec 2026, 18:00", title: "Evening workout" },
  { start: "16 Dec 2026, 18:00", title: "Evening workout" },
];

const setup = (store: LocalStore = mockStore()) => {
  const routines = liveRoutines(store);
  return { store, routines, hevy: liveHevy(store, routines) };
};
async function look(hevy: ReturnType<typeof setup>["hevy"], rows = DAY) {
  const read = readHevy(hevyCsv(...rows));
  if ("problem" in read) throw new Error(read.problem);
  return hevy.look(read.workouts);
}
const workouts = async (store: LocalStore) =>
  (await store.list<WorkoutRecord>("workout")).sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );

test("shows what will come before anything is saved", async () => {
  const { store, hevy } = setup();
  const preview = await look(hevy);
  expect(preview.workouts).toHaveLength(4);
  expect(preview.here).toBe(0);
  expect(preview.unknown).toEqual([{ name: "Zorb Press", sets: 1 }]);
  expect(preview.routines).toEqual([
    { name: "Push day", exercises: 3, on: true },
    { name: "Evening workout", exercises: 1, on: false },
  ]);
  expect(await store.rows()).toEqual([]);
});

test("saves finished workouts with their date, warm-ups, rpe and own exercises", async () => {
  const { store, hevy } = setup();
  await hevy.bring(await look(hevy), []);
  const [newest] = await workouts(store);
  expect(newest).toMatchObject({
    date: "2026-12-27",
    startedAt: new Date(2026, 11, 27, 10, 5).toISOString(),
    name: "Push day",
    sport: "lift",
    routineId: null,
    feel: null,
    pain: false,
    from: "hevy",
  });
  // The last block of 27 Dec is the day's only one: the other rows have their own start
  expect(newest!.exercises.map((e) => e.key)).toEqual([
    "barbell-bench-press",
    expect.any(String),
    expect.any(String),
  ]);
  const [bench, zorb, rowing] = newest!.exercises;
  expect(bench!.sets.map((s) => [s.warmup, s.kg, s.reps])).toEqual([
    [true, 20, 8],
    [false, 40, 8],
    [false, 42.5, 6],
  ]);
  expect(bench!.planned).toBe(2);
  expect(bench!.pain).toBeNull();
  const own = await store.list<OwnExercise>("own-exercise");
  expect(own.map((e) => [e.id, e.name])).toContainEqual([zorb!.key, "Zorb Press"]);
  expect(rowing!.sets[0]).toMatchObject({ kg: 0, reps: null, seconds: 300, meters: 1200 });
});

test("uses an own exercise of the person with the same name", async () => {
  const mine = { id: "mine", name: "zorb press", muscles: null, equipment: [], metric: "weight" };
  const { store, hevy } = setup(mockStore([{ kind: "own-exercise", id: "mine", value: mine }]));
  const preview = await look(hevy);
  expect(preview.unknown).toEqual([]);
  await hevy.bring(preview, []);
  expect((await workouts(store))[0]!.exercises[1]!.key).toBe("mine");
});

test("adds nothing when the same file comes again", async () => {
  const { store, routines, hevy } = setup();
  await hevy.bring(await look(hevy), ["Push day"]);
  const before = await store.rows();
  const again = await look(hevy);
  expect(again).toMatchObject({ here: 4, unknown: [] });
  expect(again.routines.map((r) => r.name)).toEqual(["Evening workout"]);
  expect(again.workouts).toEqual([]);
  await hevy.bring(again, []);
  expect(await store.rows()).toEqual(before);
  expect(await routines.list()).toHaveLength(1);
});

/** As a pull of SparkyFitness' own Hevy import saves it: no set has a time. */
const pulled = (change: Partial<WorkoutRecord> = {}): WorkoutRecord => ({
  id: "theirs",
  date: "2026-12-27",
  // The server says when it imported it, not when it was trained
  startedAt: "2026-12-28T09:00:00.000Z",
  finishedAt: "2026-12-28T09:00:00.000Z",
  name: "Push day",
  sport: "lift",
  routineId: null,
  feel: null,
  pain: false,
  exercises: [
    {
      entryId: "e",
      key: "barbell-bench-press",
      name: "Bench Press (Barbell)",
      supersetGroup: null,
      pain: null,
      state: null,
      program: false,
      planned: 1,
      asked: null,
      full: null,
      sets: [],
    },
  ],
  ...change,
});

test.each([
  ["from the server's Hevy import", {}],
  [
    "that started three minutes earlier",
    { name: "Other", startedAt: new Date(2026, 11, 27, 10, 2).toISOString() },
  ],
])("keeps one that is here %s", async (_, change) => {
  const there = pulled(change);
  const { store, hevy } = setup(mockStore([{ kind: "workout", id: "theirs", value: there }]));
  const preview = await look(hevy);
  expect(preview.here).toBe(1);
  expect(preview.workouts).toHaveLength(3);
  await hevy.bring(preview, []);
  expect(await store.get("workout", "theirs")).toEqual(there);
});

test("makes a routine from the last workout of a name and leaves an existing one", async () => {
  const { store, routines, hevy } = setup();
  await hevy.bring(await look(hevy), ["Push day"]);
  const [routine] = await routines.list();
  expect(routine).toMatchObject({ name: "Push day", sport: "lift", folder: null });
  const exercises = (routine as Extract<Routine, { sport: "lift" }>).exercises;
  expect(exercises.map((e) => [e.name, e.sets, e.repsMin, e.repsMax, e.timed])).toEqual([
    [byId("barbell-bench-press")!.name, 2, 6, 8, false],
    ["Zorb Press", 1, 12, 12, false],
    ["Rowing Machine", 1, 300, 300, true],
  ]);
  const mine = (await workouts(store)).filter((w) => w.name === "Push day");
  expect(mine.map((w) => w.routineId)).toEqual([routine!.id, routine!.id]);
  const other = await look(hevy, [{ start: "1 Nov 2026, 10:00" }]);
  expect(other.routines).toEqual([]);
});

test("Undo takes back the workouts, the own exercises and the routines", async () => {
  const { store, routines, hevy } = setup(
    mockStore([{ kind: "workout", id: "theirs", value: pulled() }]),
  );
  const { undo } = await hevy.bring(await look(hevy), ["Evening workout"]);
  await undo();
  expect((await store.list<WorkoutRecord>("workout")).map((w) => w.id)).toEqual(["theirs"]);
  expect(await store.list("own-exercise")).toEqual([]);
  expect(await routines.list()).toEqual([]);
});

test("saves nothing when the write fails", async () => {
  const store = mockStore();
  const broken = { ...store, write: () => Promise.reject(new Error("full")) };
  const { hevy } = setup(broken);
  await expect(hevy.bring(await look(hevy), ["Push day"])).rejects.toThrow("full");
  expect(await store.rows()).toEqual([]);
});

test("a lift that wasn't done for weeks starts lighter", async () => {
  const { store, hevy } = setup();
  await hevy.bring(await look(hevy), []);
  const days = liftDays(await workouts(store), "barbell-bench-press");
  expect(wayBack(days, "2027-02-01")).not.toBeNull();
});

test("an import doesn't end a pain, because Hevy never asked about one", async () => {
  const { store, hevy } = setup();
  const from = { day: "2026-12-15", at: "2026-12-15T10:00:00.000Z" };
  const mark = { id: "m", muscle: "chest", kind: "hurt", from, to: null };
  await store.write([{ kind: "mark", id: "m", value: mark }]);
  await hevy.bring(await look(hevy), []);
  const { marks } = await liveBody(store, mockExercises()).read("2026-12-28");
  expect(marks.map((one) => one.muscle)).toEqual(["chest"]);
});
