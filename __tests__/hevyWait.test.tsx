import { fireEvent, screen } from "@testing-library/react-native";
import { readHevy } from "../src/core/hevyCsv";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { ImportHevy } from "../src/screens/ImportHevy";
import { Settings } from "../src/screens/Settings";
import type { ConnectionServices } from "../src/services/connectionTypes";
import { liveHevy } from "../src/services/liveHevy";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveSync } from "../src/services/liveSync";
import { mockStore } from "../src/services/store/mockStore";
import { openStore } from "../src/services/store/openStore";
import { fromSession } from "../src/sync/fromSession";
import type { ExerciseSessionResponse } from "../src/sync/serverTypes";
import { syncOnce } from "../src/sync/syncOnce";
import { drawScreen, moment } from "./helpers/drawScreen";
import { fakeServer } from "./helpers/fakeServer";
import { hevyCsv } from "./helpers/hevyFile";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({
  newUuid: () => `10000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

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

const connection = { account: async () => "user" } as unknown as ConnectionServices;

async function phone(fake: ReturnType<typeof fakeServer>) {
  const store = await openStore(createRawTestDb());
  const sync = liveSync(store, connection, () => fake);
  const hevy = liveHevy(store, liveRoutines(store), sync.readHistory);
  return { store, hevy };
}

const file = (text: string) => {
  const read = readHevy(text);
  if ("problem" in read) throw new Error(read.problem);
  return read.workouts;
};

test("reads the server's history before it compares, so the server gets no double", async () => {
  const fake = fakeServer({ exercises: [BENCH] });
  const { store, hevy } = await phone(fake);
  // An earlier pass was complete, and the server's own import ran after it
  await syncOnce(store, fake, "user", "2026-12-28");
  fake.data.workouts.push(structuredClone(theirs));
  expect(await hevy.ready()).toBe(true);
  const preview = await hevy.look(file(hevyCsv({})));
  expect(preview.here).toBe(1);
  expect(preview.workouts).toEqual([]);
  await hevy.bring(preview, []);
  await syncOnce(store, fake, "user", "2026-12-28");
  expect(fake.data.workouts).toHaveLength(1);
});

test("isn't ready when the server doesn't answer", async () => {
  const fake = fakeServer({ exercises: [BENCH], workouts: [theirs] });
  const { store, hevy } = await phone(fake);
  fake.loseNext("history");
  expect(await hevy.ready()).toBe(false);
  expect(await store.list("workout")).toEqual([]);
  expect(await hevy.ready()).toBe(true);
  expect(await store.list("workout")).toHaveLength(1);
});

test("keeps the real start and length on the server and on another phone", async () => {
  const fake = fakeServer();
  const { store, hevy } = await phone(fake);
  const text = hevyCsv({}).replace(
    '"27 Dec 2026, 10:05","27 Dec 2026, 10:05"',
    '"27 Dec 2026, 10:05","27 Dec 2026, 11:05"',
  );
  await hevy.bring(await hevy.look(file(text)), []);
  await syncOnce(store, fake, "user", "2026-12-28");
  await syncOnce(store, fake, "user", "2026-12-28");
  const [sent] = fake.data.workouts;
  const there = fromSession(
    sent!,
    null,
    (id) => id,
    () => null,
  ) as WorkoutRecord;
  expect(there.startedAt).toBe(new Date(2026, 11, 27, 10, 5).toISOString());
  expect(sent!.type === "preset" && sent!.exercises[0]!.duration_minutes).toBe(60);
  const other = await phone(fake);
  expect(await other.hevy.ready()).toBe(true);
  expect((await other.hevy.look(file(text))).here).toBe(1);
});

test("says that the history can't be read, offers it again, and then shows the file", async () => {
  const store = mockStore();
  const answers = [false, true];
  const hevy = {
    ...liveHevy(store, liveRoutines(store), async () => answers.shift()!),
    pick: async () => ({ workouts: file(hevyCsv({})) }),
  };
  drawScreen(Settings, { ImportHevy }, { hevy });
  fireEvent.press(await screen.findByRole("button", { name: "Import from Hevy" }));
  await moment();
  screen.getByText(
    "Your history on the server couldn’t be read. Check the connection and try again.",
  );
  expect(screen.queryByRole("button", { name: /^Import \d/ })).toBeNull();
  const again = screen.getByRole("button", { name: "Try again" });
  fireEvent.press(again);
  fireEvent.press(again);
  await moment();
  screen.getByRole("button", { name: "Import 1 workout" });
  expect(await store.rows()).toEqual([]);
});

test("shows one when SparkyFitness' own import runs after ours was sent", async () => {
  const fake = fakeServer({ exercises: [BENCH] });
  const { store, hevy } = await phone(fake);
  await hevy.ready();
  await hevy.bring(await hevy.look(file(hevyCsv({}))), []);
  await syncOnce(store, fake, "user", "2026-12-28");
  fake.data.workouts.push(structuredClone(theirs));
  await syncOnce(store, fake, "user", "2026-12-28");
  expect(await store.list("workout")).toHaveLength(1);
  expect(fake.data.workouts).toHaveLength(2);
});
