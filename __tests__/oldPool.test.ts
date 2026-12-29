/**
 * Data that 0.1.0 and 0.2.0 wrote, read by this code. Each file has the rows of a phone with one
 * saved pool training and one that runs, each with 1 of 2 repeats of a part ticked.
 */
import { savedParts } from "../src/core/pastSwims";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { syncOnce } from "../src/sync/syncOnce";
import first from "./fixtures/pool-0.1.0.json";
import second from "./fixtures/pool-0.2.0.json";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";
import { withSets } from "./helpers/savedRows";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: async () => null }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };

let db: ReturnType<typeof createRawTestDb>;
beforeEach(() => {
  jest.useFakeTimers({
    now: Date.parse(`${TODAY}T10:45:00.000Z`),
    doNotFake: ["nextTick", "setImmediate"],
  });
  db = createRawTestDb();
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

async function phone(data: typeof first) {
  const store = await openStore(db);
  for (const { kind, id, value, shape, change } of data.store_rows) {
    await db.run("INSERT INTO store_rows (kind, id, value, shape, change) VALUES (?, ?, ?, ?, ?)", [
      kind,
      id,
      value,
      shape,
      change,
    ]);
  }
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body, alarm);
  expect(await workout.resume()).toBe("resumed");
  return { store, workout, swims: liveSwims(store, body, workout) };
}

const setsOf = ({ exercises }: WorkoutRecord) => exercises.map((e) => [e.planned, e.sets.length]);

/** Our workouts are all grouped ones there. */
const sentTo = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts.map((w) => (w.type === "preset" ? w.exercises : []));

describe.each([
  ["0.1.0", first],
  ["0.2.0", second],
])("%s", (_, data) => {
  test("the running one and the saved one are finished, shown and sent", async () => {
    const { store, workout, swims } = await phone(data);
    const [old] = await store.list<WorkoutRecord>("workout");
    expect(setsOf(old!)).toEqual([
      [2, 2],
      [2, 1],
    ]);
    const cards = (await swims.running(TODAY))!;
    expect(cards.map((card) => [card.ticked, card.of])).toEqual([
      [2, 2],
      [1, 2],
    ]);

    await swims.finish({ feel: "ok", hurt: "no", repeat: [] }, TODAY);
    const all = await store.list<WorkoutRecord>("workout");
    expect(all).toHaveLength(2);
    expect(all.map(setsOf)).toEqual([setsOf(old!), setsOf(old!)]);
    expect(all.find(({ id }) => id === old!.id)).toEqual(old);
    expect(workout.running()).toBeNull();

    const server = fakeServer();
    await syncOnce(store, server, "ann", TODAY);
    await syncOnce(store, server, "ann", TODAY);
    expect(server.data.workouts).toHaveLength(2);
    const sent = sentTo(server).map((all) => all.map((e) => e.sets.length));
    expect(sent).toEqual([
      [2, 1],
      [2, 1],
    ]);
  });

  test("a sent one that is changed later is changed there, and is still once", async () => {
    const { store, swims } = await phone(data);
    await swims.finish({ feel: "ok", hurt: "no", repeat: [], minutes: 50 }, TODAY);
    const server = fakeServer();
    await syncOnce(store, server, "ann", TODAY);
    const minutes = () =>
      sentTo(server).map((all) =>
        Math.round(all.reduce((sum, e) => sum + (e.duration_minutes ?? 0), 0)),
      );
    const [before, said] = minutes();
    expect(said).toBe(50);

    const history = liveHistory(store, mockExercises());
    for (const { id, exercises } of await store.list<WorkoutRecord>("workout")) {
      const parts = savedParts(exercises);
      await history.changeSwim(id, [withSets(parts[1]!, 2)]);
    }
    await syncOnce(store, server, "ann", TODAY);
    await syncOnce(store, server, "ann", TODAY);
    const sent = sentTo(server).map((all) => all.map((e) => e.sets.length));
    expect(sent).toEqual([
      [2, 2],
      [2, 2],
    ]);
    expect(minutes()).toEqual([before, said]);
  });

  test("the rest of the part can be ticked, and the whole part unticked", async () => {
    const { swims } = await phone(data);
    await swims.tick(1, 2, TODAY);
    expect((await swims.running(TODAY))![1]).toMatchObject({ ticked: 2, of: 2 });
    await swims.tick(1, 0, TODAY);
    expect((await swims.running(TODAY))![1]).toMatchObject({ ticked: 0, of: 2 });
  });
});
