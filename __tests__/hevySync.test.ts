import { readHevy } from "../src/core/hevyCsv";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { liveHevy } from "../src/services/liveHevy";
import { liveRoutines } from "../src/services/liveRoutines";
import { openStore } from "../src/services/store/openStore";
import { NoAnswerError } from "../src/sync/http";
import type { ExerciseSessionResponse } from "../src/sync/serverTypes";
import { syncOnce } from "../src/sync/syncOnce";
import { fakeServer } from "./helpers/fakeServer";
import { hevyCsv, type HevyRow } from "./helpers/hevyFile";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({
  newUuid: () => `10000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

const TODAY = "2026-12-28";

async function phone(rows: HevyRow[]) {
  const store = await openStore(createRawTestDb());
  const hevy = liveHevy(store, liveRoutines(store));
  const read = readHevy(hevyCsv(...rows));
  if ("problem" in read) throw new Error(read.problem);
  await hevy.bring(await hevy.look(read.workouts), []);
  return store;
}

const BENCH = {
  id: "00000000-0000-4000-8000-000000009999",
  name: "Bench Press (Barbell)",
  source: "Hevy",
  source_id: "x",
  category: null,
  modality: null,
  health_activity_type: null,
  equipment: [],
  primary_muscles: [],
  secondary_muscles: [],
  instructions: [],
};

/** As SparkyFitness' own Hevy import leaves it. */
const theirs = {
  type: "preset",
  id: "00000000-0000-4000-8000-000000008888",
  entry_date: "2026-12-27",
  name: "Push day",
  source: "Hevy",
  workout_preset_id: null,
  status: "completed",
  finished_at: null,
  total_duration_minutes: 40,
  created_at: "2026-12-28T09:00:00.000Z",
  exercises: [
    {
      id: "00000000-0000-4000-8000-000000007777",
      exercise_id: BENCH.id,
      duration_minutes: 40,
      superset_group: null,
      sets: [{ id: 1, set_number: 1, set_type: "Working Set", reps: 8, weight: 40 }],
      exercise_snapshot: BENCH,
    },
  ],
} as unknown as ExerciseSessionResponse;

const day = (i: number) => new Date(2026, 0, 1 + i).getDate();
const many = (count: number): HevyRow[] =>
  Array.from({ length: count }, (_, i) => ({
    start: `${day(i % 28)} Nov 2026, ${10 + Math.floor(i / 28)}:00`,
  }));

/** The phone has read the server's history. */
async function connected(
  store: Awaited<ReturnType<typeof phone>>,
  fake: ReturnType<typeof fakeServer>,
) {
  for (let run = 0; run < 5; run += 1) {
    if (!(await syncOnce(store, fake, "user", TODAY)).more) break;
  }
  await syncOnce(store, fake, "user", TODAY);
}

test("sends each workout with one request, with its real date and time", async () => {
  const store = await phone(many(3));
  const fake = fakeServer();
  await connected(store, fake);
  expect(fake.requests.filter((r) => r === "createWorkout")).toHaveLength(3);
  expect(
    fake.requests.filter((r) => ["readFeedback", "feedback", "updateWorkout"].includes(r)),
  ).toEqual([]);
  expect(fake.data.workouts.map((w) => w.entry_date).sort()).toEqual([
    "2026-11-01",
    "2026-11-02",
    "2026-11-03",
  ]);
});

test("goes on after a cut-off without doubles", async () => {
  const store = await phone(many(3));
  const fake = fakeServer();
  fake.loseNext("createWorkout");
  await expect(syncOnce(store, fake, "user", TODAY)).resolves.toBeDefined();
  await syncOnce(store, fake, "user", TODAY).catch((e) => {
    if (!(e instanceof NoAnswerError)) throw e;
  });
  await connected(store, fake);
  expect(fake.data.workouts).toHaveLength(3);
  expect(await store.list("workout")).toHaveLength(3);
});

test("a server workout that comes after the import doesn't double it", async () => {
  const store = await phone([{}]);
  const fake = fakeServer({ exercises: [BENCH], workouts: [theirs] });
  await connected(store, fake);
  expect(await store.list<WorkoutRecord>("workout")).toHaveLength(1);
  expect(fake.data.workouts).toHaveLength(1);
});

test("deleting the imported one leaves the server's copy", async () => {
  const store = await phone([{}]);
  const fake = fakeServer({ exercises: [BENCH], workouts: [theirs] });
  await connected(store, fake);
  const [mine] = await store.list<WorkoutRecord>("workout");
  await store.write([{ kind: "workout", id: mine!.id, value: null }]);
  await connected(store, fake);
  expect(fake.data.workouts).toHaveLength(1);
});
