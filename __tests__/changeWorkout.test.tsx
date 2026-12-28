import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Injury, type Mark, momentOf, musclesOf } from "../src/core/body";
import { type OwnExercise, type Routine, routineExercise } from "../src/core/routineTypes";
import { otherMovement, similar } from "../src/core/similar";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { ChooseExercise } from "../src/screens/ChooseExercise";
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
const CURL = "barbell-curl";

const OWN: OwnExercise = {
  ...{ id: "own-1", name: "My pulldown", muscles: null, equipment: [], metric: "weight" },
};

const lift = (id: string) => routineExercise(byId(id)!);
const nameOf = (id: string) => byId(id)!.name;
const today = () => momentOf(new Date()).day;
const daysAgo = (days: number) => momentOf(new Date(Date.now() - days * 86_400_000)).day;
/** The row of an exercise in a list. */
const row = (name: string) => new RegExp(`^${name.replace(/[()]/g, "\\$&")}(,|$)`);

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: daysAgo(1), at: `${daysAgo(1)}T10:00:00.000Z` }, to: null },
};

/** `id` at 40 kg for 10, 9 and 9. */
function done(id: string, days: number, hurt = false): WorkoutRecord {
  const date = daysAgo(days);
  const asked = [10, 9, 9].map((reps) => ({ kg: 40, reps, seconds: null }));
  const sets = asked.map((set) => ({
    ...set,
    ...{ warmup: false, setType: null, meters: null, restSeconds: null },
    ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
  }));
  return {
    ...{ id: `${id} ${date}`, date, name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel: "ok", pain: hurt },
    exercises: [
      {
        ...{ entryId: `${id} ${date}`, key: id, name: id, supersetGroup: null, state: null },
        ...{ program: false, planned: 3, asked, full: asked, sets },
        pain: hurt ? { after: 3, bar: asked } : null,
      },
    ],
  };
}

let store: ReturnType<typeof mockStore>;
let workout: WorkoutServices;

function Home() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.navigate("Workout" as never)}>
      Open
    </Text>
  );
}

const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
/** Only this moves the clock, so a busy computer can't make two quick taps slow. */
let clock = 0;
beforeEach(() => {
  clock = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());
/** Long enough that the next tap isn't the second of two quick ones. */
const later = () => {
  // Fake timers bring a clock of their own
  if ("clock" in setTimeout) jest.setSystemTime(Date.now() + 500);
  else clock += 500;
};
const check = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("checkbox", { name }));
  await moment();
};
const search = async (words: string) => {
  fireEvent.changeText(screen.getByLabelText("Search exercises"), words);
  await moment();
};

/** A workout that is going on, on its screen. */
async function draw(ids: string[], workouts: WorkoutRecord[] = []) {
  store = mockStore();
  const exercises = mockExercises({ own: [OWN] });
  const routine: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: ids.map(lift) },
  };
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  for (const value of workouts) await store.write([{ kind: "workout", id: value.id, value }]);
  const body = liveBody(store, exercises);
  workout = mockWorkout(store, body);
  await workout.start(routine, today(), []);
  drawScreen(
    Home,
    { Workout, ChooseExercise, Exercise: () => <Text>How to is open</Text> },
    { body, workout, exercises },
  );
  await press("Open");
}

/** Said after the workout has started, so that its exercises are in it. */
const injure = () => store.write([{ kind: "injury", id: shoulder.id, value: shoulder }]);
const keys = () => workout.running()!.session.exercises.map((e) => e.key);
const sets = (key: string) => workout.running()!.session.exercises.find((e) => e.key === key)!.sets;
const kg = (key: string) => sets(key).map((set) => set.kg);
const marks = async () =>
  (await store.list<Mark>("mark")).filter((mark) => mark.to === null).map((mark) => mark.muscle);

const options = (id: string) => press(`Options for ${nameOf(id)}`);
const itHurts = async (id: string, place = "Shoulder") => {
  await options(id);
  await press("It hurts");
  later();
  await press(place);
};

describe("Swap", () => {
  it("puts a similar exercise in its place", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const other = similar(BENCH, { injuries: [], marks: [], trained: {} } as never)[0]!;
    await options(BENCH);
    await press(row(other.name));
    expect(keys()).toEqual([other.id]);
  });

  it("takes an own exercise", async () => {
    await draw([BENCH]);
    await options(BENCH);
    await search("My pull");
    await press(row(OWN.name));
    expect(keys()).toEqual([OWN.id]);
  });

  it("offers no overhead press with a left shoulder injury", async () => {
    await draw([PRESS]);
    await injure();
    await options(PRESS);
    expect(screen.queryByRole("button", { name: /Overhead Press|Shoulder Press/ })).toBeNull();
  });

  it("asks before a searched exercise that loads the injury comes in", async () => {
    await draw([CURL]);
    await injure();
    await options(CURL);
    await search(nameOf(PRESS));
    await press(row(nameOf(PRESS)));
    expect(screen.getByText("Not today. It loads your left shoulder.")).toBeOnTheScreen();
    expect(keys()).toEqual([CURL]);
    later();
    await press("Do as planned");
    expect(screen.getByText("This loads your left shoulder. Do it anyway?")).toBeOnTheScreen();
    expect(keys()).toEqual([CURL]);
    later();
    await press("Do it anyway");
    expect(keys()).toEqual([PRESS]);
  });
});

describe("Add exercise", () => {
  it("adds what is chosen in the full list, also an own one", async () => {
    await draw([BENCH]);
    await press("Add exercise");
    await search("My pull");
    await check(row(OWN.name));
    await search(nameOf(CURL));
    await check(row(nameOf(CURL)));
    await press(/^Add 2/);
    expect(keys()).toEqual([BENCH, OWN.id, CURL]);
  });

  const addPress = async () => {
    await press("Add exercise");
    await search(nameOf(PRESS));
    await check(row(nameOf(PRESS)));
    await press(/^Add 1/);
  };

  it("adds one that loads an injury only after Do as planned and a yes", async () => {
    await draw([CURL]);
    await injure();
    await addPress();
    expect(screen.getByText("Not today. It loads your left shoulder.")).toBeOnTheScreen();
    later();
    await press("Do as planned");
    expect(screen.getByText("This loads your left shoulder. Do it anyway?")).toBeOnTheScreen();
    expect(keys()).toEqual([CURL]);
    later();
    await press("Do it anyway");
    expect(keys()).toEqual([CURL, PRESS]);
  });

  it("does not take the second of two quick taps as the yes to the question", async () => {
    await draw([CURL]);
    await injure();
    await addPress();
    later();
    await press("Do as planned");
    // It stands where Do as planned was
    await press("Do it anyway");
    expect(keys()).toEqual([CURL]);
  });

  it("does not take a tap on a question that has only just come", async () => {
    await draw([CURL]);
    await injure();
    await addPress();
    await press("Do as planned");
    expect(screen.queryByText("This loads your left shoulder. Do it anyway?")).toBeNull();
    expect(keys()).toEqual([CURL]);
  });

  it("leaves it out when the answer is no", async () => {
    await draw([CURL]);
    await injure();
    await addPress();
    later();
    await press("Do as planned");
    later();
    await press("Leave it out");
    expect(keys()).toEqual([CURL]);
    expect(screen.queryByText("Not today. It loads your left shoulder.")).toBeNull();
  });

  it("does not ask a second time for a chest that hurts", async () => {
    await draw([CURL]);
    const at = new Date().toISOString();
    await store.write(
      musclesOf("chest").map((muscle) => ({
        kind: "mark" as const,
        id: muscle,
        value: { id: muscle, muscle, kind: "hurt", from: { day: today(), at }, to: null },
      })),
    );
    await press("Add exercise");
    await search(nameOf(BENCH));
    await check(row(nameOf(BENCH)));
    await press(/^Add 1/);
    expect(screen.getByText("Not today. It loads your chest.")).toBeOnTheScreen();
    later();
    await press("Do as planned");
    expect(keys()).toEqual([CURL, BENCH]);
  });

  it("answers only one question with two quick taps", async () => {
    await draw([CURL]);
    const at = new Date().toISOString();
    await store.write(
      musclesOf("chest").map((muscle) => ({
        kind: "mark" as const,
        id: muscle,
        value: { id: muscle, muscle, kind: "hurt", from: { day: today(), at }, to: null },
      })),
    );
    await press("Add exercise");
    await search("Barbell");
    await check(row(nameOf(BENCH)));
    await check(row(nameOf("barbell-incline-bench-press")));
    await press(/^Add 2/);
    later();
    fireEvent.press(screen.getByRole("button", { name: "Do as planned" }));
    fireEvent.press(screen.getByRole("button", { name: "Do as planned" }));
    await moment();
    expect(keys()).toEqual([CURL, BENCH]);
  });
});

describe("It hurts", () => {
  const SAID = "Lighter today";

  it("asks where, marks it, makes the sets lighter and shows Swap", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const before = kg(BENCH);
    await options(BENCH);
    await press("It hurts");
    expect(screen.getByText("Where?")).toBeOnTheScreen();
    later();
    await press("Shoulder");
    expect(kg(BENCH)[0]).toBeLessThan(before[0]!);
    expect((await marks()).sort()).toEqual([...musclesOf("shoulder")].sort());
    expect(screen.getByText(`Swap ${nameOf(BENCH)}`)).toBeOnTheScreen();
    expect(screen.getAllByText(SAID).length).toBeGreaterThan(0);
    expect(screen.queryByText(/target stays/)).toBeNull();
    expect(screen.queryByText(/because it hurts/i, { includeHiddenElements: true })).toBeNull();
  });

  it("takes it back with Undo", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const before = kg(BENCH);
    await itHurts(BENCH);
    await press("Undo");
    expect(kg(BENCH)).toEqual(before);
    expect(await marks()).toEqual([]);
  });

  it("counts two quick taps as one", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const hurts = jest.spyOn(workout, "hurts");
    await options(BENCH);
    await press("It hurts");
    later();
    const place = screen.getByRole("button", { name: "Shoulder" });
    fireEvent.press(place);
    fireEvent.press(place);
    await moment();
    expect(hurts).toHaveBeenCalledTimes(1);
  });

  it("takes no place with the second tap on It hurts", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const hurts = jest.spyOn(workout, "hurts");
    await options(BENCH);
    await press("It hurts");
    await press("Ankle or foot");
    expect(hurts).not.toHaveBeenCalled();
    expect(screen.getByText("Where?")).toBeOnTheScreen();
  });

  it("swaps nothing with the second tap on a place", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    await itHurts(BENCH);
    const other = similar(BENCH, await liveBody(store, mockExercises()).read(today()))[0]!;
    await press(row(other.name));
    expect(keys()).toEqual([BENCH]);
    await press("It hurts");
    expect(screen.queryByText("Where?")).toBeNull();
  });

  it("says it again when the second try to save the pain fails", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    jest.useFakeTimers({ advanceTimers: true });
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await itHurts(BENCH);
    await act(() => jest.advanceTimersByTimeAsync(5000));
    expect(
      screen.getByText("The pain still isn’t saved. Keep the app open and tick a set."),
    ).toBeOnTheScreen();
    write.mockRestore();
    jest.useRealTimers();
  });

  it("says nothing more when the second try saves the pain", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    jest.useFakeTimers({ advanceTimers: true });
    jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
    await itHurts(BENCH);
    await act(() => jest.advanceTimersByTimeAsync(5000));
    expect(screen.queryByText(/still isn’t saved/)).toBeNull();
    jest.useRealTimers();
  });

  it("says when the pain could not be saved", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await itHurts(BENCH);
    expect(screen.getByText("The pain couldn’t be saved. Keep the app open.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeNull();
    write.mockRestore();
  });

  it("says when the pain could not be noted at all", async () => {
    await draw([BENCH]);
    jest.spyOn(workout, "hurts").mockRejectedValue(new Error("no store"));
    await itHurts(BENCH);
    expect(screen.getByText("The pain couldn’t be saved. Try again.")).toBeOnTheScreen();
  });

  it("is also said when every set is done", async () => {
    await draw([BENCH], [done(BENCH, 3)]);
    for (const n of [1, 2, 3]) await check(`${nameOf(BENCH)}, set ${n} done`);
    await itHurts(BENCH);
    expect(screen.getByText("Noted. Skip it or swap it today.")).toBeOnTheScreen();
  });

  it("names the physiotherapist the third time and offers other movements first", async () => {
    await draw([BENCH], [done(BENCH, 9, true), done(BENCH, 5, true)]);
    await itHurts(BENCH);
    // The card is behind the Swap sheet
    const behind = { includeHiddenElements: true };
    expect(
      screen.getByText("It hurt three times. See a physiotherapist.", behind),
    ).toBeOnTheScreen();
    expect(screen.getByText("Swap for another movement")).toBeOnTheScreen();
    const body = await liveBody(store, mockExercises()).read(today());
    const first = otherMovement(BENCH, "shoulder", body).slice(0, 3);
    const offered = screen.getAllByTestId("still").length;
    for (const exercise of first) {
      expect(screen.getByRole("button", { name: row(exercise.name) })).toBeOnTheScreen();
    }
    expect(offered).toBeGreaterThan(3);
  });
});
