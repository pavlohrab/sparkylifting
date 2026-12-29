/** An empty cardio workout: no plan, the clock counts up, parts are added as they come. */
import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Cardio } from "../src/cardio/screens/Cardio";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { kcal } from "../src/cardio/services/record";
import { mockCardio } from "../src/cardio/services/mock";
import type { SavedCardio } from "../src/cardio/services/types";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const DAY = "2026-12-28";
let clock = Date.parse("2026-12-28T10:00:00");
beforeEach(() => (clock = Date.parse("2026-12-28T10:00:00")));
const pass = (sec: number) => (clock += sec * 1000);

const setup = (store = mockStore()) => ({
  store,
  cardio: mockCardio({}, { now: () => clock }, store),
});

async function saved(t = setup(), said = {}) {
  const run = (await t.cardio.running())!;
  const result = await t.cardio.finish(run.running.uid, said);
  if (result.state !== "saved") throw new Error(result.state);
  return result.entry as SavedCardio;
}

describe("the clock", () => {
  test("counts up, stands while paused and survives a killed app", async () => {
    const t = setup();
    expect(await t.cardio.start({ empty: "bike" }, DAY)).toMatchObject({ state: "started" });
    pass(90);
    expect(await t.cardio.running()).toMatchObject({ spent: 90, done: 90, over: false });
    await t.cardio.pause();
    pass(1000);
    const again = setup(t.store);
    expect(await again.cardio.running()).toMatchObject({ spent: 90, paused: true });
    await again.cardio.goOn();
    pass(3600);
    expect(await again.cardio.running()).toMatchObject({ spent: 3690, over: false });
  });

  test("Next part ends a part without a length, and a part with one counts down and goes on", async () => {
    const t = setup();
    await t.cardio.start({ empty: "tread" }, DAY);
    pass(120);
    expect(await t.cardio.addPart("bike", 5)).toEqual({ state: "added" });
    await t.cardio.addPart("row", null);
    await t.cardio.nextPart();
    pass(60);
    expect(await t.cardio.running()).toMatchObject({ part: 2, parts: 3, left: 240, spent: 60 });
    pass(250);
    expect(await t.cardio.running()).toMatchObject({ part: 3, spent: 10, done: 430 });
    const entry = await saved(t);
    expect(entry.steps.map((s) => [s.machine, s.sec])).toEqual([
      ["tread", 120],
      ["bike", 300],
      ["row", 10],
    ]);
    // The longest one says what it was
    expect(entry).toMatchObject({ machine: "bike", done: 430, planned: 430, name: "Cardio" });
  });

  test("the typed numbers count from when they were typed", async () => {
    const t = setup();
    await t.cardio.start({ empty: "tread" }, DAY);
    pass(30);
    await t.cardio.setNumber("speed", 5);
    pass(570);
    await t.cardio.setNumber("speed", 6.5);
    await t.cardio.setNumber("inc", 2);
    pass(600);
    const entry = await saved(t);
    expect(entry.steps.map((s) => [s.sec, s.speed, s.inc])).toEqual([
      [600, 5, undefined],
      [600, 6.5, 2],
    ]);
    expect(kcal(entry)).toBeGreaterThan(0);
  });

  test("a typed distance is saved", async () => {
    const t = setup();
    await t.cardio.start({ empty: "run" }, DAY);
    pass(600);
    expect(await saved(t, { km: 1.5 })).toMatchObject({ km: 1.5, machine: "run" });
  });
});

describe("the plan and pain", () => {
  test("leaves the plan and what comes next as they were", async () => {
    const t = setup();
    await t.cardio.follow("row-learn");
    const before = [await t.cardio.plan(DAY), await t.cardio.suggest(DAY, "row")];
    await t.cardio.start({ empty: "row" }, DAY);
    pass(1800);
    await saved(t, { feel: "easy" });
    expect([await t.cardio.plan(DAY), await t.cardio.suggest(DAY, "row")]).toEqual(before);
  });

  test("It hurts makes it lighter, and a closed machine can't be added", async () => {
    const t = setup();
    await t.cardio.start({ empty: "tread" }, DAY);
    await t.cardio.setNumber("speed", 7);
    await t.cardio.setNumber("inc", 4);
    pass(100);
    expect(await t.cardio.hurt("knee", "little")).toBe("eased");
    const run = (await t.cardio.running())!;
    expect(run.step.set!.speed).toBeLessThan(7);
    expect(run.step.set!.inc).toBe(0);
    expect(run.step.effort).toBeLessThanOrEqual(2);
    expect(await t.cardio.addPart("row", null)).toMatchObject({ state: "closed" });
    pass(100);
    expect(await saved(t)).toMatchObject({ hurt: "knee" });
    expect(await t.cardio.start({ empty: "row" }, DAY)).toMatchObject({ state: "closed" });
  });
});

describe("the screens", () => {
  const wait = async () => {
    await act(() => jest.advanceTimersByTimeAsync(600));
  };
  const press = async (name: string | RegExp) => {
    fireEvent.press(screen.getByRole("button", { name }));
    await wait();
  };
  beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") }));
  afterEach(() => jest.useRealTimers());

  test("choose a machine, Start, add a part, go to it and save", async () => {
    const cardio = { ...mockCardio(), onChange: () => () => {} };
    const Go = () => {
      const navigation = useNavigation<{ navigate(name: string, p: object): void }>();
      useEffect(() => navigation.navigate("Cardio", { empty: true }), [navigation]);
      return null;
    };
    drawScreen(Go, { Cardio, CardioRun }, { cardio });
    await wait();
    await press("Bike");
    await press("Start");
    await press("Add part");
    await press("Rower");
    await press("Add");
    await act(() => jest.advanceTimersByTimeAsync(70_000));
    await press("Next part");
    await act(() => jest.advanceTimersByTimeAsync(70_000));
    await press("Pause");
    await press("Finish");
    expect(screen.getByText("Rower")).toBeTruthy();
    await press(/^Save/);
    expect(await cardio.list()).toHaveLength(1);
  });
});

test("after a visit to the running workout the discard is asked again", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") });
  const wait = () => act(() => jest.advanceTimersByTimeAsync(600));
  const press = async (name: string) => {
    fireEvent.press(screen.getByRole("button", { name }));
    await wait();
  };
  const cardio = { ...mockCardio(), onChange: () => () => {} };
  await cardio.start({ empty: "row" }, DAY);
  type Nav = { navigate(name: string, p?: object): void; goBack(): void };
  let navigation!: Nav;
  // As the plus sheet leaves it, after its yes
  const Go = () => {
    const own = useNavigation<Nav>();
    useEffect(() => {
      navigation = own;
      own.navigate("Cardio", { empty: true, instead: "Cardio" });
    }, [own]);
    return null;
  };
  drawScreen(Go, { Cardio, Workout: () => null }, { cardio });
  await wait();
  await act(async () => navigation.navigate("Workout"));
  await wait();
  await act(async () => navigation.goBack());
  await wait();
  await press("Bike");
  await press("Start");
  expect(screen.getByText("Cardio is still running")).toBeTruthy();
  expect((await cardio.running())!.step.machine).toBe("row");
  jest.useRealTimers();
});
