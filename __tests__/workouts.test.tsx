import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { dayBefore, momentOf } from "../src/core/body";
import { liftDays, painCap } from "../src/core/painCap";
import { byId } from "../src/catalog/types";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import { changeSet, tick } from "../src/core/running";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockBody } from "../src/services/mockBody";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { mockWorkout } from "../src/services/mockWorkout";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const HELPED = "machine-assisted-pull-up";
const TODAY = momentOf(new Date()).day;
const ago = (days: number) => dayBefore(TODAY, days);

const set = (kg: number, reps: number, more: Partial<DoneSet> = {}): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: "normal" },
  ...{ restSeconds: 90, rir: 2, rpe: 8 },
  ...{ startedAt: "2026-01-05T10:00:00.000Z", completedAt: "2026-01-05T10:01:00.000Z" },
  ...more,
});
const done = (key: string, sets: DoneSet[], more: Partial<DoneExercise> = {}): DoneExercise => ({
  ...{ entryId: `entry-${key}`, key, name: key === BENCH ? "Bench press" : key },
  ...{ supersetGroup: null, pain: null, state: null, program: false },
  ...{ planned: sets.length, asked: null, full: null, sets },
  ...more,
});
const workout = (
  id: string,
  date: string,
  exercises: DoneExercise[] = [done(BENCH, [set(60, 10)])],
  more: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  ...{ id, date, name: id, sport: "lift", routineId: null, feel: "ok", pain: false },
  ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T10:45:00.000Z`, exercises },
  ...more,
});
const rows = (...all: WorkoutRecord[]) =>
  all.map((value) => ({ kind: "workout" as const, id: value.id, value }));
const read = (store: LocalStore, id: string) => store.get<WorkoutRecord>("workout", id);
const historyOf = (store: LocalStore) => liveHistory(store, mockExercises());

describe("the list", () => {
  it("has the workouts of every sport, newest first, 20 on a page", async () => {
    const many = Array.from({ length: 21 }, (_, i) => workout(`w${i}`, ago(30 - i)));
    const swim = workout("swim", ago(1), [done("swim-easy", [set(0, 0, { meters: 800 })])], {
      sport: "swim",
    });
    const history = historyOf(mockStore(rows(...many, swim)));
    const { entries: first } = await history.past(1, TODAY);
    expect(first).toHaveLength(20);
    expect(first[0]).toEqual({
      ...{ sessionId: "swim", date: ago(1), name: "swim", sport: "swim" },
      ...{ minutes: 45, kgLifted: 0, meters: 800, gear: [] },
    });
    expect(first[1]).toMatchObject({ sessionId: "w20", kgLifted: 600 });
    const both = (await history.past(2, TODAY)).entries;
    expect(both.slice(20).map((w) => w.sessionId)).toEqual(["w1", "w0"]);
  });

  it("shows both workouts of a day", async () => {
    const late = workout("late", ago(2), undefined, { finishedAt: `${ago(2)}T20:00:00.000Z` });
    const history = historyOf(mockStore(rows(workout("early", ago(2)), late)));
    expect((await history.onDay(ago(2))).map((w) => w.sessionId)).toEqual(["late", "early"]);
    expect((await history.past(1, TODAY)).days).toEqual([ago(2)]);
  });
});

describe("change", () => {
  const pain = { after: 1, bar: [] };
  const bench = done(BENCH, [set(60, 10, { setType: "drop" }), set(60, 10)]);

  it("keeps the other fields of a set, and Undo changes it back", async () => {
    const before = workout("a", ago(1), [bench, done(HELPED, [set(20, 8)])]);
    const store = mockStore(rows(before));
    const sets = [set(60, 9), set(60, 10), set(60, 7)].map(({ kg, reps, seconds, warmup }) => ({
      ...{ kg, reps, seconds, warmup },
    }));
    const { undo } = await historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets }]);
    const now = (await read(store, "a"))!;
    expect(now.exercises[0]!.sets[0]).toEqual({ ...bench.sets[0]!, reps: 9 });
    expect(now.exercises[0]!.sets[2]).toEqual({
      ...{ kg: 60, reps: 7, seconds: null, warmup: false, meters: null, setType: null },
      ...{ restSeconds: null, rir: null, rpe: null, startedAt: null },
      completedAt: bench.sets[1]!.completedAt,
    });
    expect(now.exercises[1]).toEqual(before.exercises[1]);
    await undo();
    expect(await read(store, "a")).toEqual(before);
    await undo();
    expect(await read(store, "a")).toEqual(before);
  });

  const logged = ({ kg, reps, seconds, warmup }: DoneSet) => ({ kg, reps, seconds, warmup });
  const three = [1, 2, 3].map((rir) =>
    set(60, 10, { rir, rpe: 10 - rir, completedAt: `2026-01-05T10:0${rir}:00.000Z` }),
  );

  it("leaves each set its own times and effort when one in the middle goes", async () => {
    const store = mockStore(rows(workout("a", ago(1), [done(BENCH, three)])));
    const sets = [logged(three[0]!), null, logged(three[2]!)];
    await historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets }]);
    expect((await read(store, "a"))!.exercises[0]!.sets).toEqual([three[0], three[2]]);
  });

  it("doesn't count a set from after the pain as one that hurt", async () => {
    const sets = [set(40, 10), set(60, 10)];
    const before = workout("a", ago(1), [done(BENCH, sets, { pain: { after: 1, bar: [] } })]);
    const store = mockStore(rows(before));
    await historyOf(store).change("a", [
      { entryId: `entry-${BENCH}`, sets: [null, logged(sets[1]!)] },
    ]);
    expect((await read(store, "a"))!.exercises[0]!.pain).toEqual({
      ...{ after: 0, bar: [{ kg: 40, reps: 10, seconds: null }] },
    });
  });

  it("doesn't check off a new set where no set was checked off", async () => {
    const imported = set(60, 10, { startedAt: null, completedAt: null });
    const store = mockStore(rows(workout("a", ago(1), [done(BENCH, [imported])])));
    const sets = [logged(imported), logged(imported)];
    await historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets }]);
    expect((await read(store, "a"))!.exercises[0]!.sets[1]!.completedAt).toBeNull();
  });

  it("keeps the pain when every set of that exercise goes", async () => {
    const before = workout("a", ago(1), [{ ...bench, pain }, done(HELPED, [set(20, 8)])]);
    const store = mockStore(rows(before));
    await historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets: [] }]);
    const left = (await read(store, "a"))!.exercises[0]!;
    expect(left.sets).toEqual([]);
    expect(left.pain).toEqual({ after: 0, bar: [{ kg: 60, reps: 10, seconds: null }] });
  });

  it("leaves out an exercise without pain that has no set left", async () => {
    const store = mockStore(rows(workout("a", ago(1), [bench, done(HELPED, [set(20, 8)])])));
    await historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets: [] }]);
    expect((await read(store, "a"))!.exercises.map((e) => e.key)).toEqual([HELPED]);
  });

  it("refuses to leave no set at all, also with a pain, and says why", async () => {
    const before = workout("a", ago(1), [{ ...bench, pain }]);
    const store = mockStore(rows(before));
    await expect(
      historyOf(store).change("a", [{ entryId: `entry-${BENCH}`, sets: [] }]),
    ).rejects.toThrow("One set has to stay. To remove everything, delete the workout.");
    expect(await read(store, "a")).toEqual(before);
  });
});

describe("the next weight after a correction", () => {
  const found = byId(BENCH)!;
  const ROUTINE: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
    exercises: [routineExercise(found)],
  };

  async function corrected(hurt: boolean, kg = 20) {
    const store = await openStore(createRawTestDb());
    const bench = done(BENCH, [set(kg * 10, 10)], hurt ? { pain: { after: 1, bar: [] } } : {});
    await store.write(rows(workout("a", ago(3), [bench], { routineId: "r1" })));
    const workouts = liveWorkout(store, liveBody(store, mockExercises()), {
      set: async () => {},
      exact: async () => true,
      openExactSettings: async () => {},
    });
    const next = async () =>
      (await workouts.prepare(ROUTINE, TODAY, [])).targets[BENCH]!.sets.map((s) => s.kg);
    const typo = await next();
    await historyOf(store).change("a", [
      { entryId: `entry-${BENCH}`, sets: [{ kg, reps: 10, seconds: null, warmup: false }] },
    ]);
    return { typo, now: await next(), store };
  }

  it("comes from the changed sets", async () => {
    const { typo, now } = await corrected(false);
    expect(Math.max(...typo)).toBeGreaterThanOrEqual(200);
    expect(Math.max(...now)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...now)).toBeLessThanOrEqual(25);
  });

  it("is capped under the corrected weight after a pain", async () => {
    // Above the empty bar, so that there is a step down
    const { now, store } = await corrected(true, 40);
    expect(Math.max(...now)).toBeLessThan(40);
    expect(Math.max(...now)).toBeGreaterThanOrEqual(20);
    const e = { catalogId: BENCH, stepKg: 2.5 };
    const cap = painCap(
      liftDays(await store.list<WorkoutRecord>("workout"), BENCH),
      e as never,
      TODAY,
    );
    expect(cap).toMatchObject({ unit: "kg" });
  });
});

describe("a corrected workout that is repeated", () => {
  const ROUTINE: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
    exercises: [routineExercise(byId(BENCH)!)],
  };

  /** A finished workout of the app where the person chose to repeat the sets. */
  async function repeated(store: LocalStore, kg: number, repeat = [BENCH]) {
    const workouts = liveWorkout(store, liveBody(store, mockExercises()), {
      set: async () => {},
      exact: async () => true,
      openExactSettings: async () => {},
    });
    await workouts.start(ROUTINE, TODAY, []);
    await workouts.change((r) => ({
      ...r,
      session: r.session.exercises[0]!.sets.reduce(
        (session, { id }) =>
          tick(changeSet(session, id, { kg, reps: 10 }), id, new Date().toISOString()),
        r.session,
      ),
    }));
    const { sessionId } = await workouts.finish({ feel: "ok", hurt: "no", repeat }, TODAY);
    // Some days later, when the muscles are rested and nothing else holds the weight
    const next = async () =>
      (await workouts.prepare(ROUTINE, ago(-4), [])).targets[BENCH]!.sets.map((s) => s.kg);
    return { workouts, sessionId, next };
  }

  async function correct(store: LocalStore, id: string, kg: number | null) {
    const { entryId, sets } = (await read(store, id))!.exercises[0]!;
    const to = sets.map(({ reps, seconds, warmup }) =>
      kg === null ? null : { kg, reps, seconds, warmup },
    );
    return historyOf(store).change(id, [{ entryId, sets: to }]);
  }

  it("repeats the corrected weight, and after Undo the old one", async () => {
    const store = await openStore(createRawTestDb());
    const { sessionId, next } = await repeated(store, 200);
    const { undo } = await correct(store, sessionId, 20);
    expect(await next()).toEqual([20, 20, 20]);
    await undo();
    expect(await next()).toEqual([200, 200, 200]);
  });

  it("repeats nothing of an exercise whose sets are all removed", async () => {
    const store = mockStore();
    const { sessionId } = await repeated(store, 200);
    const record = (await read(store, sessionId))!;
    record.exercises.push(done(HELPED, [set(20, 8)]));
    await store.write(rows(record));
    await correct(store, sessionId, null);
    expect(await store.get("hold", BENCH)).toBeNull();
  });

  /** Removes all sets of the bench press, in a workout that has another exercise too. */
  async function removeAll(store: LocalStore, id: string) {
    const record = (await read(store, id))!;
    record.exercises.push(done(HELPED, [set(20, 8)]));
    await store.write(rows(record));
    return correct(store, id, null);
  }

  it("has the older repeat again when a later one without it loses its sets", async () => {
    const store = await openStore(createRawTestDb());
    await repeated(store, 100);
    const later = await repeated(store, 40, []);
    const { undo } = await removeAll(store, later.sessionId);
    expect(await store.get("hold", BENCH)).toMatchObject({ sets: [{ kg: 100 }, {}, {}] });
    await undo();
    expect(await store.get("hold", BENCH)).toBeNull();
  });

  it("repeats nothing of a deleted workout after a later one lost its sets", async () => {
    const store = await openStore(createRawTestDb());
    const first = await repeated(store, 100);
    const later = await repeated(store, 200);
    await removeAll(store, later.sessionId);
    await first.workouts.remove(first.sessionId);
    expect(await store.get("hold", BENCH)).toBeNull();
  });

  it("stays corrected when a later workout is deleted", async () => {
    const store = await openStore(createRawTestDb());
    const first = await repeated(store, 200);
    const second = await repeated(store, 100);
    await correct(store, first.sessionId, 20);
    await second.workouts.remove(second.sessionId);
    expect(await first.next()).toEqual([20, 20, 20]);
  });
});

describe("Strength", () => {
  it("has no line for one workout, and less help is better", async () => {
    const history = historyOf(
      mockStore(
        rows(
          workout("a", ago(14), [done(HELPED, [set(30, 8)]), done(BENCH, [set(60, 8)])]),
          workout("b", ago(1), [done(HELPED, [set(25, 8), set(35, 8)])]),
        ),
      ),
    );
    expect((await history.strength(TODAY)).lines).toEqual([
      { key: HELPED, name: HELPED, help: true, kgs: [30, 25] },
    ]);
  });
});

describe("Progress", () => {
  async function draw(...all: WorkoutRecord[]) {
    const store = mockStore(rows(...all));
    const body = mockBody();
    drawScreen(
      Progress,
      {},
      {
        body,
        history: historyOf(store),
        workout: mockWorkout(store, body),
      },
    );
    await moment();
    return store;
  }
  const press = async (name: string | RegExp) => {
    fireEvent.press(
      screen.getByRole(name === "Workouts" || name === "Strength" ? "tab" : "button", { name }),
    );
    await moment();
  };

  it("deletes a workout with its dot, and Undo brings it back", async () => {
    await draw(workout("Push", ago(0)));
    await press("Workouts");
    expect(screen.getByRole("button", { name: /Workouts of/ })).toBeTruthy();
    await press(/^Push/);
    await press("Delete workout");
    await press("Delete workout");
    expect(screen.queryByRole("button", { name: /^Push/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Workouts of/ })).toBeNull();
    await press("Undo");
    expect(screen.getByRole("button", { name: /^Push/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Workouts of/ })).toBeTruthy();
  });

  it("has days of 48 to tap in the calendar", async () => {
    await draw(workout("Push", ago(0)));
    await press("Workouts");
    const { style, hitSlop } = screen.getByRole("button", { name: /Workouts of/ }).props;
    const { minHeight } = StyleSheet.flatten(style);
    expect(minHeight + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(48);
  });

  it("says that an exercise without sets hurt", async () => {
    await draw(workout("Push", ago(0), [done(BENCH, [], { pain: { after: 0, bar: [] } })]));
    await press("Workouts");
    await press(/^Push/);
    expect(screen.getByText("It hurt")).toBeTruthy();
  });

  it("changes a set, and Undo changes it back", async () => {
    const store = await draw(workout("Push", ago(0)));
    await press("Workouts");
    await press(/^Push/);
    await press("Change sets");
    fireEvent.changeText(screen.getByLabelText("Bench press, set 1, reps"), "9");
    await press("Save changes");
    expect((await read(store, "Push"))!.exercises[0]!.sets[0]!.reps).toBe(9);
    await press("Undo");
    expect((await read(store, "Push"))!.exercises[0]!.sets[0]!.reps).toBe(10);
  });

  it("takes a forgotten weight and a forgotten set", async () => {
    const store = await draw(workout("Push", ago(0), [done(BENCH, [set(0, 10)])]));
    await press("Workouts");
    await press(/^Push/);
    await press("Change sets");
    fireEvent.changeText(screen.getByLabelText("Bench press, set 1, kg"), "40");
    await press("Add set to Bench press");
    fireEvent.changeText(screen.getByLabelText("Bench press, set 2, reps"), "8");
    await press("Save changes");
    const { sets } = (await read(store, "Push"))!.exercises[0]!;
    expect(sets.map(({ kg, reps }) => [kg, reps])).toEqual([
      [40, 10],
      [40, 8],
    ]);
  });

  it("removes the set with 0 reps and leaves the others as they were", async () => {
    const sets = [1, 2, 3].map((rir) => set(60, 10, { rir }));
    const store = await draw(workout("Push", ago(0), [done(BENCH, sets)]));
    await press("Workouts");
    await press(/^Push/);
    await press("Change sets");
    fireEvent.changeText(screen.getByLabelText("Bench press, set 2, reps"), "0");
    await press("Save changes");
    expect((await read(store, "Push"))!.exercises[0]!.sets).toEqual([sets[0], sets[2]]);
  });

  it("shows what a swim was, and doesn't change it", async () => {
    const swim = done("swim-easy", [set(0, 0, { meters: 800, reps: null, rir: null })]);
    await draw(workout("Swim", ago(0), [swim], { sport: "swim" }));
    await press("Workouts");
    await press(/^Swim.*800 m/);
    expect(screen.getByText("800 m")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change sets" })).toBeNull();
  });

  it("says why a change can't be made", async () => {
    await draw(workout("Push", ago(0)));
    await press("Workouts");
    await press(/^Push/);
    await press("Change sets");
    fireEvent.changeText(screen.getByLabelText("Bench press, set 1, reps"), "0");
    await press("Save changes");
    expect(screen.getByText(/One set has to stay/)).toBeTruthy();
  });

  it("shows 20 more", async () => {
    await draw(...Array.from({ length: 21 }, (_, i) => workout(`W${i}`, ago(30 - i))));
    await press("Workouts");
    expect(screen.queryByRole("button", { name: /^W0,/ })).toBeNull();
    await press("Show more");
    expect(screen.getByRole("button", { name: /^W0,/ })).toBeTruthy();
  });

  it("opens the workouts of a day from its dot", async () => {
    await draw(workout("Push", ago(0)), workout("Pull", ago(0)));
    await press("Workouts");
    await press(/Workouts of/);
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Pu(sh|ll)/ }).length).toBeGreaterThanOrEqual(2);
  });

  it("shows the strength of an exercise with two workouts", async () => {
    await draw(workout("a", ago(14)), workout("b", ago(0), [done(BENCH, [set(65, 8)])]));
    await press("Strength");
    // Once in its line and once as a new best
    expect(screen.getAllByText("Bench press")).toHaveLength(2);
    expect(screen.getAllByText("65 kg")).toHaveLength(2);
    expect(screen.getByText("+5 kg")).toBeTruthy();
  });
});
