import { byId } from "../src/catalog/types";
import type { Injury } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine } from "../src/core/routineTypes";
import { changeRest, restLeft, stopRest, tick, untick } from "../src/core/running";
import type { LiveSession } from "../src/core/running";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const START = Date.parse("2026-12-27T10:00:00.000Z");
const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";

const exercise = (id: string, restSeconds = 120) => {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), sets: 3, restSeconds };
};
const bench: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: [exercise(BENCH)] },
};

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: "2026-12-26", at: "2026-12-26T20:00:00.000Z" }, to: null },
};

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };

const service = () => liveWorkout(store, liveBody(store, mockExercises()), alarm);
const savedRow = () => store.get<Running>("running", "current");

/** Seconds after the start. */
const goTo = (seconds: number) => jest.setSystemTime(START + seconds * 1000);
const now = () => new Date().toISOString();

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: START });
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  db.close();
});

async function started(routine = bench, asPlanned: string[] = []) {
  const lifting = service();
  expect(await lifting.start(routine, TODAY, asPlanned)).toEqual({ state: "started" });
  return lifting;
}

/** The app was stopped and opens again on the same file. */
async function reopened() {
  store = await openStore(db);
  alarm.set.mockClear();
  return service();
}

function runningOf(lifting: WorkoutServices): Running {
  const running = lifting.running();
  if (!running) throw new Error("Nothing is running");
  return running;
}
const setsOf = (lifting: WorkoutServices) =>
  runningOf(lifting).session.exercises.flatMap(({ sets }) => sets);
const timesOf = (lifting: WorkoutServices) => setsOf(lifting).map((set) => set.completedAt);
const idOf = (lifting: WorkoutServices, index: number) => setsOf(lifting)[index]?.id ?? "";

const session = (f: (s: LiveSession) => LiveSession) => (r: Running) => ({
  ...r,
  session: f(r.session),
});
const tickSet = (lifting: WorkoutServices, index: number) => {
  const id = idOf(lifting, index);
  return lifting.change(session((s) => tick(s, id, now())));
};
const untickSet = (lifting: WorkoutServices, index: number) => {
  const id = idOf(lifting, index);
  return lifting.change(session((s) => untick(s, id)));
};

/** The workout that Finish saves, with the id of the session. */
const finished = ({ session: { id, name, startedAt } }: Running): WorkoutRecord => ({
  ...{ id, name, startedAt, date: TODAY, finishedAt: "2026-12-27T11:00:00.000Z", sport: "lift" },
  ...{ routineId: null, feel: "ok", pain: false, exercises: [] },
});
const saveFinished = (value: WorkoutRecord) =>
  store.write([{ kind: "workout", id: value.id, value }]);

describe("an app that was stopped", () => {
  it("shows the ticked sets with their times", async () => {
    const first = await started();
    goTo(60);
    await tickSet(first, 0);
    goTo(200);
    await tickSet(first, 1);
    const before = first.running();

    const lifting = await reopened();
    expect(lifting.running()).toBeNull();
    expect(await lifting.resume()).toBe("resumed");
    expect(timesOf(lifting)).toEqual([
      "2026-12-27T10:01:00.000Z",
      "2026-12-27T10:03:20.000Z",
      null,
    ]);
    expect(lifting.running()).toEqual(before);
  });

  it("shows a set as open that was ticked and unticked", async () => {
    const first = await started();
    await tickSet(first, 0);
    await untickSet(first, 0);
    const lifting = await reopened();
    await lifting.resume();
    expect(timesOf(lifting)).toEqual([null, null, null]);
    expect(runningOf(lifting).session.rest).toBeNull();
  });

  it("goes on with the time since Start", async () => {
    await started();
    goTo(1800);
    const lifting = await reopened();
    await lifting.resume();
    expect(runningOf(lifting).session.startedAt).toBe("2026-12-27T10:00:00.000Z");
  });

  it("goes on with a rest and plans its notification once", async () => {
    await tickSet(await started(), 0);
    goTo(50);
    const lifting = await reopened();
    await lifting.resume();
    expect(restLeft(runningOf(lifting).session, now())).toBe(70);
    expect(alarm.set.mock.calls).toEqual([["2026-12-27T10:02:00.000Z"]]);

    expect(await lifting.resume()).toBe("resumed");
    expect(alarm.set).toHaveBeenCalledTimes(1);
  });

  it("has no rest that ended a minute ago", async () => {
    await tickSet(await started(), 0);
    goTo(180);
    const lifting = await reopened();
    await lifting.resume();
    expect(runningOf(lifting).session.rest).toBeNull();
    expect(timesOf(lifting)[0]).toBe("2026-12-27T10:00:00.000Z");
    expect(alarm.set).not.toHaveBeenCalled();
  });

  it("knows what was as planned, the day and what hurt", async () => {
    await store.write([{ kind: "injury", id: shoulder.id, value: shoulder }]);
    const both = { ...bench, exercises: [exercise(BENCH), exercise(PRESS)] };
    const first = await started(both, [PRESS]);
    const hurt: Running["hurt"] = [
      { key: BENCH, name: "Bench press", area: "arm", pain: { after: 1, bar: [] } },
    ];
    await first.change((r) => ({ ...r, hurt }));
    const before = runningOf(first);
    // The body can change after the start
    await store.write([{ kind: "injury", id: shoulder.id, value: null }]);

    const lifting = await reopened();
    await lifting.resume();
    const { asPlanned, day, hurt: hurtNow, states } = runningOf(lifting);
    expect(asPlanned).toEqual([PRESS]);
    expect(day).toEqual(before.day);
    expect(day.changes).not.toEqual([]);
    expect(states).toEqual(before.states);
    expect(hurtNow).toEqual(hurt);
  });

  it("has nothing without a row, and tells nobody", async () => {
    const lifting = service();
    const listener = jest.fn();
    lifting.onChange(listener);
    expect(await lifting.resume()).toBe("none");
    expect(lifting.running()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it("leaves a row in the file that can't be read", async () => {
    await started();
    await db.run("UPDATE store_rows SET value = '{half a workout' WHERE kind = 'running'");
    const lifting = await reopened();
    expect(await lifting.resume()).toBe("none");
    expect((await store.unreadable(["running"]))[0]?.text).toBe("{half a workout");
  });

  it("has nothing when the store fails, and the row stays for the next time", async () => {
    await tickSet(await started(), 0);
    const lifting = await reopened();
    jest.spyOn(store, "row").mockRejectedValueOnce(new Error("disk I/O error"));
    expect(await lifting.resume()).toBe("none");
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("disk I/O error"), "ERROR");
    expect(await lifting.resume()).toBe("resumed");
    expect(timesOf(lifting)[0]).not.toBeNull();
  });

  it("shows a workout that is read late", async () => {
    await tickSet(await started(), 0);
    const lifting = await reopened();
    const listener = jest.fn();
    lifting.onChange(listener);
    const row = await store.row("running", "current");
    let answer: (value: typeof row) => void = () => {};
    jest.spyOn(store, "row").mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const coming = lifting.resume();
    const starting = lifting.start(bench, TODAY, []);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(listener).not.toHaveBeenCalled();
    answer(row);
    expect(await coming).toBe("resumed");
    expect(listener).toHaveBeenCalledTimes(1);
    // A tap on Start in the meantime doesn't take its place
    expect(await starting).toEqual({ state: "running", name: "Upper" });
    expect(timesOf(lifting)[0]).not.toBeNull();
  });

  it("goes on with changes after it came back", async () => {
    await tickSet(await started(), 0);
    const second = await reopened();
    await second.resume();
    await tickSet(second, 1);
    const third = await reopened();
    await third.resume();
    expect(timesOf(third).filter((time) => time !== null)).toHaveLength(2);
  });
});

describe("a finished workout", () => {
  it.each(["saved", "deleted again", "one that can't be read"])(
    "doesn't come back when it is %s",
    async (how) => {
      const record = finished(runningOf(await started()));
      await saveFinished(record);
      if (how === "deleted again") {
        await store.write([{ kind: "workout", id: record.id, value: null }]);
      }
      if (how === "one that can't be read") {
        await db.run("UPDATE store_rows SET value = '{half' WHERE kind = 'workout'");
      }
      const workouts = await store.list("workout");
      const lifting = await reopened();
      expect(await lifting.resume()).toBe("none");
      expect(lifting.running()).toBeNull();
      expect(await store.row("running", "current")).toMatchObject({ deleted: true });
      expect(await store.list("workout")).toEqual(workouts);
      expect(workouts).toHaveLength(how === "saved" ? 1 : 0);
    },
  );

  it("doesn't come back with a start either", async () => {
    const old = runningOf(await started());
    await saveFinished(finished(old));
    const lifting = await reopened();
    expect(await lifting.start(bench, TODAY, [])).toEqual({ state: "started" });
    expect(runningOf(lifting).session.id).not.toBe(old.session.id);
  });

  it("isn't written again by a change that comes late", async () => {
    const lifting = await started();
    // Finish, from another service on the same store
    const record = finished(runningOf(lifting));
    await store.write([
      { kind: "workout", id: record.id, value: record },
      { kind: "running", id: "current", value: null },
    ]);
    await tickSet(lifting, 0);
    expect(await store.row("running", "current")).toMatchObject({ deleted: true });
    expect(lifting.running()).toBeNull();
    expect(alarm.set).toHaveBeenLastCalledWith(null);
  });
});

describe("change", () => {
  it("is on the screen at once and in the row with the answer", async () => {
    const lifting = await started();
    const seen: (string | null | undefined)[] = [];
    const stop = lifting.onChange(() => seen.push(timesOf(lifting)[0]));
    const saving = tickSet(lifting, 0);
    expect(seen).toEqual(["2026-12-27T10:00:00.000Z"]);
    await saving;
    expect(await savedRow()).toEqual(lifting.running());
    stop();
    await untickSet(lifting, 0);
    expect(seen).toHaveLength(1);
  });

  it("writes the last of ten in a row, and not each one", async () => {
    const lifting = await started();
    const write = jest.spyOn(store, "write");
    const id = idOf(lifting, 0);
    const all = Array.from({ length: 10 }, (_, index) =>
      lifting.change(
        session((s) => ({
          ...s,
          exercises: s.exercises.map((e) => ({
            ...e,
            sets: e.sets.map((set) => (set.id === id ? { ...set, kg: index + 1 } : set)),
          })),
        })),
      ),
    );
    await Promise.all(all);
    expect((await savedRow())?.session.exercises[0]?.sets[0]?.kg).toBe(10);
    expect(await savedRow()).toEqual(lifting.running());
    expect(write.mock.calls.length).toBeLessThan(10);
  });

  it("plans the notification only when the rest has changed", async () => {
    const lifting = await started();
    await tickSet(lifting, 0);
    await lifting.change((r) => ({ ...r, asPlanned: [BENCH] }));
    await lifting.change(session((s) => changeRest(s, 30, now())));
    await lifting.change(session(stopRest));
    expect(alarm.set.mock.calls).toEqual([
      ["2026-12-27T10:02:00.000Z"],
      ["2026-12-27T10:02:30.000Z"],
      [null],
    ]);
  });

  it("does nothing without a running workout", async () => {
    const f = jest.fn((r: Running) => r);
    await service().change(f);
    expect(f).not.toHaveBeenCalled();
    expect(await store.row("running", "current")).toBeNull();
  });

  it("is saved when a listener throws", async () => {
    const lifting = await started();
    lifting.onChange(() => {
      throw new Error("a screen that is gone");
    });
    await tickSet(lifting, 0);
    expect(await savedRow()).toEqual(lifting.running());
    expect(timesOf(lifting)[0]).not.toBeNull();
  });

  it("keeps the tick when a write fails, and the next change saves both", async () => {
    const lifting = await started();
    jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
    await tickSet(lifting, 0);
    expect(timesOf(lifting)[0]).not.toBeNull();
    expect((await savedRow())?.session.exercises[0]?.sets[0]?.completedAt).toBeNull();
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("disk full"), "ERROR");

    await tickSet(lifting, 1);
    const again = await reopened();
    await again.resume();
    expect(timesOf(again).filter((time) => time !== null)).toHaveLength(2);
  });

  it("tries a write that failed once more after a few seconds", async () => {
    const lifting = await started();
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await tickSet(lifting, 0);
    write.mockRestore();
    await jest.advanceTimersByTimeAsync(5000);
    const again = await reopened();
    await again.resume();
    expect(timesOf(again)[0]).not.toBeNull();
  });

  it("isn't tried again after a discard", async () => {
    const lifting = await started();
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await tickSet(lifting, 0);
    write.mockRestore();
    await lifting.discard();
    await jest.advanceTimersByTimeAsync(5000);
    expect(await store.row("running", "current")).toMatchObject({ deleted: true });
  });

  it("wins over another write of the same workout", async () => {
    const lifting = await started();
    await store.write([{ kind: "running", id: "current", value: await savedRow() }]);
    await tickSet(lifting, 0);
    expect(await savedRow()).toEqual(lifting.running());
    expect(timesOf(lifting)[0]).not.toBeNull();
  });

  it("doesn't write over another workout", async () => {
    const lifting = await started();
    const mine = runningOf(lifting);
    const other = { ...mine, session: { ...mine.session, id: "other" } };
    await store.write([{ kind: "running", id: "current", value: other }]);
    await tickSet(lifting, 0);
    expect(await savedRow()).toEqual(other);
    expect(lifting.running()).toEqual(other);
  });

  it("copies a row that can't be read before it writes over it", async () => {
    const lifting = await started();
    await db.run(
      "UPDATE store_rows SET value = '{half', change = change + 1 WHERE kind = 'running'",
    );
    await tickSet(lifting, 0);
    expect(await savedRow()).toEqual(lifting.running());
    expect((await store.list<{ text: string }>("snapshot"))[0]?.text).toBe("{half");
  });
});

describe("the end", () => {
  it("stays when a change comes right before or during a discard", async () => {
    const lifting = await started();
    await Promise.all([tickSet(lifting, 0), lifting.discard(), tickSet(lifting, 1)]);
    expect(lifting.running()).toBeNull();
    expect(await store.row("running", "current")).toMatchObject({ deleted: true });
    expect(await (await reopened()).resume()).toBe("none");
  });

  it("is told to the listeners, as a start and a return are", async () => {
    const lifting = service();
    const seen: (string | undefined)[] = [];
    const watch = (one: WorkoutServices) =>
      one.onChange(() => seen.push(one.running()?.session.name));
    watch(lifting);
    await lifting.start(bench, TODAY, []);
    const again = await reopened();
    watch(again);
    await again.resume();
    await again.discard();
    expect(seen).toEqual(["Upper", "Upper", undefined]);
  });
});
