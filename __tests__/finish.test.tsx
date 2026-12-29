import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Injury, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Finish } from "../src/screens/Finish";
import { Workout } from "../src/screens/Workout";
import { liveBody } from "../src/services/liveBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const bench = byId(BENCH)!.name;
const press = byId(PRESS)!.name;

const today = () => momentOf(new Date()).day;
const daysAgo = (days: number) => momentOf(new Date(Date.now() - days * 86_400_000)).day;

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: daysAgo(1), at: `${daysAgo(1)}T10:00:00.000Z` }, to: null },
};

/** Bench press at `kg` for 10, 10 and 10. */
function done(kg: number, days: number, hurt = false): WorkoutRecord {
  const date = daysAgo(days);
  const asked = [10, 10, 10].map((reps) => ({ kg, reps, seconds: null }));
  const sets = asked.map((set) => ({
    ...set,
    ...{ warmup: false, setType: null, meters: null, restSeconds: null },
    ...{ rir: null, rpe: null, startedAt: null, completedAt: `${date}T10:30:00.000Z` },
  }));
  return {
    ...{ id: `done ${date}`, date, name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: `e ${date}`, key: BENCH, name: bench, supersetGroup: null, state: null },
        ...{ program: false, planned: 3, asked, full: asked, sets },
        pain: hurt ? { after: 3, bar: [] } : null,
      },
    ],
  };
}

const routine: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: [BENCH, PRESS].map((id) => routineExercise(byId(id)!)),
};

let store: ReturnType<typeof mockStore>;
let workout: WorkoutServices;
let finish: jest.SpyInstance;

function Home() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.navigate("Workout" as never)}>
      Open
    </Text>
  );
}
function Saved() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.goBack()}>
      Saved is open
    </Text>
  );
}

const tap = async (name: string | RegExp, nth = 0) => {
  fireEvent.press(screen.getAllByRole("button", { name })[nth]!);
  await moment();
};
const button = (name: string | RegExp, nth = 0) => screen.getAllByRole("button", { name })[nth]!;
const isOn = (name: string) => !!button(name).props.accessibilityState?.selected;
const isOff = (name: string) => !!button(name).props.accessibilityState?.disabled;

/** Ticks all sets of these exercises. */
const tickAll = (...keys: string[]) =>
  act(async () => {
    const all = workout.running()!.session.exercises.filter((e) => keys.includes(e.key));
    for (const { id } of all.flatMap((e) => e.sets)) {
      await workout.change((r) => ({
        ...r,
        session: tick(r.session, id, new Date().toISOString()),
      }));
    }
  });

async function start(workouts: WorkoutRecord[] = [done(40, 7)]) {
  store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  for (const value of workouts) await store.write([{ kind: "workout", id: value.id, value }]);
  const body = liveBody(store, mockExercises());
  workout = mockWorkout(store, body);
  finish = jest.spyOn(workout, "finish");
  await workout.start(routine, today(), []);
  drawScreen(Home, { Workout, Finish, Saved }, { body, workout });
}
/** Android stops the app, and a new one opens the Finish screen of the same store. */
async function restart() {
  screen.unmount();
  const body = liveBody(store, mockExercises());
  workout = mockWorkout(store, body);
  finish = jest.spyOn(workout, "finish");
  await act(async () => void (await workout.resume()));
  drawScreen(Home, { Workout, Finish, Saved }, { body, workout });
  await openFinish();
}
const openFinish = async () => {
  await tap("Open");
  await tap("Finish");
};
/** A workout with the bench press done, on its Finish screen. */
async function draw(workouts?: WorkoutRecord[]) {
  await start(workouts);
  await tickAll(BENCH);
  await openFinish();
}
/** The lines with sets, such as "40 kg × 10, 10, 10". */
const shownSets = () => screen.queryAllByText(/^[\d.]+ kg ×/).map((one) => one.props.children);
/** Makes every set of the running workout this heavy. */
const lighten = (kg: number) =>
  act(() =>
    workout.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((set) => ({ ...set, kg })),
        })),
      },
    })),
  );
const injure = () => store.write([{ kind: "injury", id: shoulder.id, value: shoulder }]);
const hurtsBench = () => act(async () => void (await workout.hurts(BENCH, "shoulder", today())));
const answers = () => finish.mock.calls.at(-1)![0];

/** The one line about a pain, which opens the exercises and places. */
const openPain = () => tap("Did something hurt?");

describe("Did something hurt?", () => {
  it("shows exercises and places only after a tap on the line", async () => {
    await draw();
    expect(screen.queryByRole("button", { name: bench })).toBeNull();
    await openPain();
    expect([bench, press, "Something else"].map(isOn)).toEqual([false, false, false]);
    expect(screen.queryByRole("button", { name: "No" })).toBeNull();
  });

  it("has the exercise that hurt in the workout chosen already, and it stays", async () => {
    await start();
    await hurtsBench();
    await openFinish();
    await openPain();
    expect(isOn(bench)).toBe(true);
    await tap(bench);
    expect(isOn(bench)).toBe(true);
    await tap("Save workout");
    expect(answers().hurt).toEqual([{ key: BENCH, area: "shoulder" }]);
  });

  it("isn't waited for, also with a left shoulder injury", async () => {
    await start();
    await injure();
    await tickAll(BENCH);
    await openFinish();
    expect(isOff("Save workout")).toBe(false);
    await tap("Save workout");
    expect(answers().hurt).toBeNull();
  });

  it("takes two exercises, each with its place", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap(press);
    await tap("Shoulder", 0);
    await tap("Knee", 1);
    await tap("Save workout");
    expect(answers().hurt).toEqual([
      { key: BENCH, area: "shoulder" },
      { key: PRESS, area: "knee" },
    ]);
  });

  it("keeps a pain whose place nobody said, also after a stop of the app", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap("Something else");
    expect(isOff("Save workout")).toBe(false);
    await restart();
    await tap("Save workout");
    expect(answers().hurt).toEqual([
      { key: BENCH, area: "other" },
      { key: null, area: "other" },
    ]);
    const [, saved] = await store.list<WorkoutRecord>("workout");
    expect(saved!.pain).toBe(true);
    expect(saved!.exercises[0]!.pain).not.toBeNull();
  });

  it("keeps a pain whose place nobody said when the workout is thrown away", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await act(() => workout.discard());
    const lost = await store.list<WorkoutRecord>("lost-pain");
    expect(lost[0]!.exercises.map((e) => e.key)).toEqual([BENCH]);
  });

  it("makes the overhead press lighter at once, and the next Finish asks anew", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap("Shoulder");
    await tap("Save workout");
    const next = await workout.prepare(routine, today(), []);
    expect(next.items[1]!.kind).toBe("light");

    await tap("Saved is open");
    await act(async () => void (await workout.start(routine, today(), [PRESS])));
    await openFinish();
    expect(screen.queryByRole("button", { name: "Shoulder" })).toBeNull();
    expect(screen.queryAllByRole("button", { selected: true })).toEqual([]);
  });

  it("keeps what was chosen after a look back at the workout", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap("Shoulder");
    await tap("Back");
    await tap("Finish");
    // What will be saved is on the screen
    expect([isOn(bench), isOn("Shoulder")]).toEqual([true, true]);
  });

  it("keeps a chosen exercise that was then swapped out, so its place can be said", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap("Back");
    await act(() =>
      workout.change((r) => ({
        ...r,
        session: { ...r.session, exercises: r.session.exercises.filter((e) => e.key !== BENCH) },
      })),
    );
    await tickAll(PRESS);
    await tap("Finish");
    await openPain();
    await tap("Shoulder");
    await tap("Save workout");
    expect(finish.mock.calls[0]![0].hurt).toEqual([{ key: BENCH, area: "shoulder" }]);
  });

  it("says nothing about a doctor or what a place does", async () => {
    await draw();
    await openPain();
    await tap(bench);
    await tap("Shoulder");
    expect(screen.queryByText(/doctor|physiotherapist|We mark it/)).toBeNull();
  });

  it("says to take it easy after Too hard", async () => {
    await draw();
    await tap("Just right");
    expect(screen.queryByText("Tomorrow, take it easy.")).toBeNull();
    await tap("Too hard");
    expect(screen.getByText("Tomorrow, take it easy.")).toBeTruthy();
    expect(screen.getByText("Rest or train other muscles.")).toBeTruthy();
  });

  it("saves a pain that was no exercise", async () => {
    await draw();
    await openPain();
    await tap("Something else");
    await tap("Knee");
    await tap("Save workout");
    expect(answers().hurt).toEqual([{ key: null, area: "knee" }]);
  });
});

describe("After a stop of the app", () => {
  it("has each answer as it was said", async () => {
    await draw();
    await tap("Too hard");
    await restart();
    expect(isOn("Too hard")).toBe(true);
    await openPain();
    await tap(press);
    await restart();
    await openPain();
    expect(isOn(press)).toBe(true);
    await tap("Shoulder");
    await restart();
    await openPain();
    expect([isOn(press), isOn("Shoulder")]).toEqual([true, true]);
    await tap("Save workout");
    expect(answers()).toEqual({
      ...{ feel: "hard", hurt: [{ key: PRESS, area: "shoulder" }], repeat: [] },
    });
  });

  it("keeps what to repeat", async () => {
    await draw();
    await tap(/Repeat today/);
    await restart();
    await tap("Save workout");
    expect(answers()).toEqual({ feel: null, hurt: null, repeat: [BENCH] });
  });

  it("draws no equipment above what was done", async () => {
    await draw();
    expect(screen.getByText("kg lifted")).toBeTruthy();
    expect(screen.queryByTestId(/^gear-/, { includeHiddenElements: true })).toBeNull();
  });

  it("keeps the answers after one more ticked set", async () => {
    await draw();
    await tap("Too easy");
    await tap("Back");
    await tickAll(PRESS);
    await restart();
    expect(isOn("Too easy")).toBe(true);
  });

  it("shows a tap before it is written", async () => {
    await draw();
    jest.spyOn(store, "write").mockReturnValue(new Promise(() => {}));
    await tap("Too hard");
    expect(isOn("Too hard")).toBe(true);
  });

  it.each([
    ["no answer", { feel: "hard" }],
    ["a place that can't be read", { answer: { chosen: { [BENCH]: "wrist" } }, repeat: 5 }],
  ])("opens a running workout with %s", async (_, atFinish) => {
    await draw();
    const row = await store.get<object>("running", "current");
    await store.write([{ kind: "running", id: "current", value: { ...row, atFinish } }]);
    await restart();
    // Nothing is guessed, and a pain without its place still asks for it
    expect(
      ["Shoulder", "Knee"]
        .flatMap((name) => screen.queryAllByRole("button", { name }))
        .filter((one) => one.props.accessibilityState.selected),
    ).toEqual([]);
    await tap("Too easy");
    expect(isOn("Too easy")).toBe(true);
  });

  it("keeps Next time on the screen while something else is tapped", async () => {
    await draw();
    const shown = shownSets();
    expect(shown).not.toEqual([]);
    jest.spyOn(workout, "preview").mockReturnValue(new Promise(() => {}));
    await tap("Too easy");
    expect(shownSets()).toEqual(shown);
  });

  it("opens a running workout that has nothing said yet", async () => {
    await draw();
    expect((await store.get<object>("running", "current"))!).not.toHaveProperty("atFinish");
    await restart();
    expect(screen.queryAllByRole("button", { selected: true })).toEqual([]);
    await tap("Save workout");
    expect(answers()).toEqual({ feel: null, hurt: null, repeat: [] });
  });
});

describe("Repeat today’s sets", () => {
  it("gives exactly the ticked sets", async () => {
    await start([]);
    await lighten(40);
    await act(async () => {
      const [first, second] = workout.running()!.session.exercises[0]!.sets;
      for (const { id } of [first!, second!]) {
        await workout.change((r) => ({
          ...r,
          session: tick(r.session, id, new Date().toISOString()),
        }));
      }
    });
    await openFinish();
    await tap(/Repeat today/);
    expect(shownSets()).toEqual(["40 kg × 8, 8"]);
  });

  it("is not there when the suggestion is the same", async () => {
    await start([]);
    await lighten(40);
    await tickAll(BENCH);
    await openFinish();
    // A hard day is repeated by itself
    await tap("Too hard");
    expect(screen.queryByRole("button", { name: /Repeat today/ })).toBeNull();
  });
});

describe("Next time", () => {
  it("says why the bench press gets lighter", async () => {
    await start([done(62.5, 7)]);
    await injure();
    await tickAll(BENCH);
    await openFinish();
    expect(screen.getByText("Next time 55 kg, because of your left shoulder.")).toBeTruthy();
  });

  it("shows the weight that the finish then gives", async () => {
    await start([done(62.5, 7)]);
    await injure();
    await lighten(40);
    await tickAll(BENCH);
    await openFinish();
    const shown = shownSets();
    await tap("Save workout");
    const { targets } = await finish.mock.results.at(-1)!.value;
    const sets = targets[BENCH].sets as { kg: number; reps: number }[];
    expect(shown).toEqual([`${sets[0]!.kg} kg × ${sets.map(({ reps }) => reps).join(", ")}`]);
  });

  it("says the lighter weight at once when a pain is chosen", async () => {
    await draw();
    expect(shownSets()[0]).toMatch(/^40 kg ×/);
    await openPain();
    await tap(bench);
    // Lighter before its place is said
    expect(shownSets()).toEqual(["35 kg × 11, 11, 11"]);
    await tap("Shoulder");
    expect(shownSets()).toEqual(["35 kg × 11, 11, 11"]);
    expect(screen.getByText(/It hurt, so next time it is lighter: 35 kg\./)).toBeTruthy();
  });

  it("keeps the answer of the newest question", async () => {
    await start();
    await tickAll(BENCH);
    const late: (() => void)[] = [];
    const real = workout.preview;
    jest.spyOn(workout, "preview").mockImplementation(async (a, day) => {
      const targets = await real(a, day);
      if (a.hurt) return targets;
      return new Promise((done) => late.push(() => done(targets)));
    });
    await openFinish();
    await openPain();
    await tap(bench);
    await tap("Shoulder");
    await act(async () => late.forEach((answer) => answer()));
    expect(shownSets()).toEqual(["35 kg × 11, 11, 11"]);
  });

  it("says nothing about next time when it can’t be worked out, and saves", async () => {
    await start();
    await tickAll(BENCH);
    jest.spyOn(workout, "preview").mockResolvedValue({});
    await openFinish();
    expect(shownSets()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Repeat today’s sets" })).toBeNull();
    await tap("Save workout");
    expect(screen.getByText("Saved is open")).toBeTruthy();
  });

  it("sends to a physiotherapist after the third pain in a row", async () => {
    await start([done(62.5, 14, true), done(55, 7, true)]);
    await hurtsBench();
    await tickAll(BENCH);
    await openFinish();
    expect(screen.getByText("It hurt three times. See a physiotherapist.")).toBeTruthy();
  });

  it("repeats today’s sets, and takes that back", async () => {
    await draw();
    const suggested = shownSets();
    await tap("Repeat today’s sets");
    expect(screen.getByText("You repeat today’s sets.")).toBeTruthy();
    expect(shownSets()).toEqual(["40 kg × 11, 11, 11"]);
    await tap("Use our suggestion");
    expect(screen.queryByText("You repeat today’s sets.")).toBeNull();
    expect(shownSets()).toEqual(suggested);
    await tap("Repeat today’s sets");
    await tap("Use our suggestion");
    await tap("Save workout");
    expect(answers().repeat).toEqual([]);
  });

  it("saves what to repeat", async () => {
    await draw();
    await tap("Repeat today’s sets");
    await tap("Save workout");
    expect(answers().repeat).toEqual([BENCH]);
  });

  it("offers no repeat for an exercise that hurt", async () => {
    await draw();
    await openPain();
    await tap(bench);
    expect(screen.queryByRole("button", { name: "Repeat today’s sets" })).toBeNull();
  });

  it("offers no repeat for an exercise that was lighter today", async () => {
    await start();
    await injure();
    await tickAll(BENCH);
    await openFinish();
    expect(screen.queryByRole("button", { name: "Repeat today’s sets" })).toBeNull();
  });
});

describe("Save workout", () => {
  it("finishes once on two taps and opens Saved, with no way back to Finish", async () => {
    await draw();
    const save = button("Save workout");
    fireEvent.press(save);
    fireEvent.press(save);
    await moment();
    expect(finish).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Saved is open")).toBeTruthy();
    await tap("Saved is open");
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
  });

  it("says when it failed, and keeps the sets", async () => {
    await draw();
    finish.mockRejectedValueOnce(new Error("disk full"));
    await tap("Save workout");
    expect(screen.getByText("Your workout wasn’t saved. Try again.")).toBeTruthy();
    expect(screen.queryByText("Saved is open")).toBeNull();
    const sets = workout.running()!.session.exercises[0]!.sets;
    expect(sets.every((set) => set.completedAt !== null)).toBe(true);
    await tap("Save workout");
    expect(screen.getByText("Saved is open")).toBeTruthy();
  });

  it("can’t be tapped without a ticked set or a pain", async () => {
    await start();
    await openFinish();
    expect(screen.getByText("No sets are ticked yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
  });
});

describe("What was done", () => {
  it("has the weight lifted as the big number", async () => {
    await draw();
    expect(screen.getByText("1,320")).toBeTruthy();
    expect(screen.getByText("kg lifted")).toBeTruthy();
    expect(screen.getByLabelText("Sets, 3")).toBeTruthy();
    expect(screen.getByLabelText("Exercises, 1")).toBeTruthy();
    expect(screen.getByLabelText(/^Time, /)).toBeTruthy();
  });

  it("counts the sets when nothing was lifted", async () => {
    await start([]);
    await lighten(0);
    await tickAll(BENCH);
    await openFinish();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("sets done")).toBeTruthy();
  });
});
