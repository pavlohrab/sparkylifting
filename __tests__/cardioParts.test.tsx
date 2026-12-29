/** The parts of an empty cardio workout: taken away, over, changed late and in the log. */
import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { ExerciseType } from "react-native-health-connect";
import { Cardio } from "../src/cardio/screens/Cardio";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { CardioSheet } from "../src/cardio/screens/Detail";
import { mockCardio } from "../src/cardio/services/mock";
import { kcal } from "../src/cardio/services/record";
import type { SavedCardio } from "../src/cardio/services/types";
import { cardioAsWorkout } from "../src/services/healthRecords";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const DAY = "2026-12-28";
let clock = 0;
beforeEach(() => (clock = Date.parse("2026-12-28T10:00:00")));
const pass = (sec: number) => (clock += sec * 1000);
const setup = () => mockCardio({}, { now: () => clock }, mockStore());
type Mock = ReturnType<typeof setup>;

const steps = async (cardio: Mock) => (await cardio.running())!.running.steps;
const machines = async (cardio: Mock) => (await steps(cardio)).map((s) => s.machine);
async function saved(cardio: Mock, said = {}) {
  const result = await cardio.finish((await cardio.running())!.running.uid, said);
  if (result.state !== "saved") throw new Error(result.state);
  return result.entry as SavedCardio;
}

describe("Remove", () => {
  test("takes a waiting part away, and Undo puts it back in its place", async () => {
    const cardio = setup();
    await cardio.start({ empty: "tread" }, DAY);
    await cardio.addPart("bike", 5);
    await cardio.addPart("ellip", 10);
    const [, bike] = await steps(cardio);
    const taken = (await cardio.removePart(bike!.id!))!;
    expect(await machines(cardio)).toEqual(["tread", "ellip"]);
    // A second tap takes nothing else
    expect(await cardio.removePart(bike!.id!)).toBeNull();
    expect(await taken.undo()).toEqual({ state: "added" });
    // Nor does a second Undo add it twice
    await taken.undo();
    expect(await machines(cardio)).toEqual(["tread", "bike", "ellip"]);
    expect((await steps(cardio))[1]).toMatchObject({ sec: 300 });
  });

  test("a part that has begun stays", async () => {
    const cardio = setup();
    await cardio.start({ empty: "tread" }, DAY);
    await cardio.addPart("bike", 5);
    const [, bike] = await steps(cardio);
    pass(60);
    await cardio.nextPart();
    expect(await cardio.removePart(bike!.id!)).toBeNull();
    expect(await machines(cardio)).toEqual(["tread", "bike"]);
  });

  test("Undo doesn't bring back a machine that a pain has closed since", async () => {
    const cardio = setup();
    await cardio.start({ empty: "bike" }, DAY);
    await cardio.addPart("row", 5);
    const taken = (await cardio.removePart((await steps(cardio))[1]!.id!))!;
    await cardio.hurt("shoulder", "little");
    expect(await taken.undo()).toMatchObject({ state: "closed" });
    expect(await machines(cardio)).not.toContain("row");
  });
});

test("a pain takes the waiting parts away whose machine it closes, and Undo gives them back", async () => {
  const cardio = setup();
  await cardio.start({ empty: "bike" }, DAY);
  await cardio.addPart("row", 5);
  await cardio.addPart("bike", 5);
  pass(60);
  let undo = async () => {};
  expect(await cardio.hurt("shoulder", "little", (u) => (undo = u.undo))).toBe("eased");
  expect(await machines(cardio)).not.toContain("row");
  await undo();
  expect(await machines(cardio)).toContain("row");
});

test("a part added after the last one ran out starts when it is added", async () => {
  const cardio = setup();
  await cardio.start({ empty: "tread" }, DAY);
  await cardio.addPart("bike", 5);
  pass(60);
  await cardio.nextPart();
  pass(1000);
  expect(await cardio.running()).toMatchObject({ over: true, done: 360 });
  await cardio.addPart("ellip", 10);
  pass(20);
  expect(await cardio.running()).toMatchObject({ over: false, part: 3, spent: 20, done: 380 });
});

test("only the part that is on is open after a number was changed in it", async () => {
  const cardio = setup();
  await cardio.start({ empty: "tread" }, DAY);
  await cardio.setNumber("speed", 5, 1);
  pass(100);
  await cardio.setNumber("speed", 6, 1);
  expect((await steps(cardio)).map((s) => !!s.open)).toEqual([false, true]);
});

test("a number typed for a part that has just ended doesn't go to the next one", async () => {
  const cardio = setup();
  await cardio.start({ empty: "tread" }, DAY);
  await cardio.addPart("run", null);
  pass(100);
  await cardio.nextPart();
  await cardio.setNumber("speed", 5, 1);
  expect((await steps(cardio)).map((s) => s.set?.speed)).toEqual([5, undefined]);
  // One that was already set stays
  await cardio.setNumber("speed", 9, 1);
  expect((await steps(cardio)).map((s) => s.set?.speed)).toEqual([5, undefined]);
});

test("two quick steps count twice", async () => {
  const cardio = setup();
  await cardio.start({ empty: "tread" }, DAY);
  await cardio.setNumber("speed", 5, 1);
  const more = (old: number | undefined) => (old ?? 0) + 0.5;
  await Promise.all([cardio.setNumber("speed", more, 1), cardio.setNumber("speed", more, 1)]);
  expect((await steps(cardio))[0]!.set!.speed).toBe(6);
});

test("an empty workout leaves today's workout of the plan on offer", async () => {
  const cardio = setup();
  await cardio.follow("row-learn");
  const before = await cardio.today(DAY);
  expect(before.state).toBe("offer");
  await cardio.start({ empty: "row" }, DAY);
  pass(600);
  await saved(cardio);
  expect((await cardio.today(DAY)).state).toBe("offer");
});

test.each([
  ["to before the start", 3600],
  ["by less than the workout", 120],
])("a phone clock that is set back %s takes no time away", async (_, back) => {
  const cardio = setup();
  await cardio.start({ empty: "bike" }, DAY);
  pass(600);
  await cardio.running();
  pass(-back);
  expect(await cardio.running()).toMatchObject({ spent: 600 });
  pass(30);
  expect(await cardio.running()).toMatchObject({ spent: 630 });
  await cardio.pause();
  expect(await cardio.running()).toMatchObject({ spent: 630, done: 630 });
});

describe("what is saved", () => {
  test("Health Connect gets the longest machine and the whole time", async () => {
    const cardio = setup();
    await cardio.start({ empty: "tread" }, DAY);
    pass(120);
    await cardio.addPart("bike", 10);
    await cardio.nextPart();
    pass(300);
    const workout = cardioAsWorkout(await saved(cardio));
    expect(workout.sessionType).toBe(ExerciseType.BIKING_STATIONARY);
    expect(Date.parse(workout.finishedAt) - Date.parse(workout.startedAt)).toBe(420_000);
  });

  test("a fast treadmill counts as running", async () => {
    const at = async (speed: number) => {
      const cardio = setup();
      await cardio.start({ empty: "tread" }, DAY);
      await cardio.setNumber("speed", speed, 1);
      pass(600);
      return saved(cardio);
    };
    const fast = await at(10);
    expect(fast.steps[0]!.run).toBe(true);
    expect((await at(5)).steps[0]!.run).toBe(false);
    // 0.18 ml for each meter: 10 km/h, 10 min, 70 kg
    expect(kcal(fast, 70)).toBeCloseTo(105, 0);
  });

  test("a typed distance counts only for the time on foot", async () => {
    const cardio = setup();
    await cardio.start({ empty: "bike" }, DAY);
    pass(1800);
    await cardio.addPart("run", null);
    await cardio.nextPart();
    pass(600);
    const entry = await saved(cardio, { km: 2 });
    const bike = kcal({ ...entry, km: undefined, steps: entry.steps.slice(0, 1) }, 70);
    // 12 km/h for 10 min: 0.18 * 200 * 70 * 10 * 0.005
    expect(kcal(entry, 70) - bike).toBeCloseTo(126, 0);
  });

  test("keeps no part that never began", async () => {
    const cardio = setup();
    await cardio.start({ empty: "bike" }, DAY);
    await cardio.addPart("row", 10);
    pass(600);
    const entry = await saved(cardio);
    expect(entry.all.map((s) => [s.machine, s.sec])).toEqual([["bike", 600]]);
    await cardio.setMinutes(entry.uid, 12);
    const longer = (await cardio.get(entry.uid)) as SavedCardio;
    expect(longer.steps.map((s) => [s.machine, s.sec])).toEqual([["bike", 720]]);
  });
});

describe("the screens", () => {
  const wait = async (ms = 600) => {
    await act(() => jest.advanceTimersByTimeAsync(ms));
  };
  const press = async (name: string | RegExp) => {
    fireEvent.press(screen.getByRole("button", { name }));
    await wait();
  };
  beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") }));
  afterEach(() => jest.useRealTimers());

  async function begin() {
    const cardio = { ...mockCardio(), onChange: () => () => {} };
    const Go = () => {
      const navigation = useNavigation<{ navigate(name: string, p: object): void }>();
      useEffect(
        () => navigation.navigate("Cardio", { empty: true, machine: "tread" }),
        [navigation],
      );
      return null;
    };
    drawScreen(Go, { Cardio, CardioRun }, { cardio });
    await wait();
    await press("Start");
    return cardio;
  }

  test("Remove and Undo", async () => {
    const cardio = await begin();
    await press("Add part");
    await press("Bike");
    await press("Add");
    await press("Remove Bike");
    expect(await machines(cardio)).toEqual(["tread"]);
    // The message stands above every button, so none moves under the finger
    const order = screen.getAllByText(/^(Bike removed\.|Add part)$/);
    expect(order.map(({ props }) => props.children)).toEqual(["Bike removed.", "Add part"]);
    await press("Undo");
    expect(await machines(cardio)).toEqual(["tread", "bike"]);
  });

  test("Finish shows a part once, also when its speed was changed", async () => {
    await begin();
    await press("More speed");
    await wait(60_000);
    await press("More speed");
    await wait(60_000);
    await press("Pause");
    await press("Finish");
    expect(screen.getAllByText("Treadmill")).toHaveLength(1);
  });

  test("after the last part ran out, Back leads to Add part", async () => {
    const cardio = await begin();
    await press("Add part");
    fireEvent.changeText(screen.getByLabelText("Minutes (optional)"), "1");
    await press("Add");
    await wait(30_000);
    await press("Next part");
    await wait(70_000);
    // Finish takes no tap in its first moment
    await wait();
    await press("Back");
    await press("Add part");
    await press("Bike");
    await press("Add");
    await press("Go on");
    await wait(5000);
    expect(await cardio.running()).toMatchObject({ over: false, part: 3 });
  });

  test("Workouts shows the numbers of each part", async () => {
    const cardio = setup();
    await cardio.start({ empty: "tread" }, DAY);
    await cardio.setNumber("speed", 5.5, 1);
    await cardio.setNumber("inc", 2, 1);
    pass(600);
    await cardio.addPart("bike", null);
    await cardio.nextPart();
    await cardio.setNumber("level", 7, 2);
    pass(300);
    const { uid } = await saved(cardio, { km: 1 });
    const Sheet = () => <CardioSheet uid={uid} onClose={() => {}} onDone={() => {}} />;
    drawScreen(Sheet, {}, { cardio: { ...cardio, onChange: () => () => {} } });
    await wait();
    expect(screen.getByText("Treadmill, 5.5 km/h, 2% incline")).toBeTruthy();
    expect(screen.getByText("Bike, level 7")).toBeTruthy();
    expect(screen.getByText(/1 km/)).toBeTruthy();
  });
});
