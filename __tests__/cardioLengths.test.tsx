/** Whatever hurts and whatever was done before: the lit length is the one that starts. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { useEffect } from "react";
import { Cardio } from "../src/cardio/screens/Cardio";
import type { Machine } from "../src/cardio/core";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const TODAY = "2026-12-28";
beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") }));
afterEach(() => jest.useRealTimers());
const wait = (ms = 600) => act(() => jest.advanceTimersByTimeAsync(ms));

/** The same numbers in every run. */
function dice(seed: number) {
  let a = seed * 7919 + 1;
  return (n: number) => {
    a = (a * 48271) % 2147483647;
    return a % n;
  };
}

const MACHINES: Machine[] = ["tread", "ellip", "row", "bike", "climb", "run"];
const AREAS = ["knee", "shoulder", "back", "ankle", "hip", "elbow", "wrist", "neck"] as const;
const IDS: Record<string, string[]> = {
  tread: ["tread-walk-10m", "tread-walk-20m"],
  ellip: ["ellip-first10", "ellip-easy20"],
  row: ["row-r1", "row-r3"],
  bike: ["bike-easy10", "bike-easy20"],
  climb: ["climb-mini", "climb-easy-10m"],
  run: ["run-brisk"],
};
const PLANS: Partial<Record<Machine, string>> = { run: "run", row: "row-learn", tread: "walk" };

const cases = MACHINES.flatMap((machine, m) =>
  Array.from({ length: 10 }, (_, i) => ({ machine, seed: m * 100 + i })),
);

test.each(cases)("$machine, $seed", async ({ machine, seed }) => {
  const roll = dice(seed);
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  // What was done on this machine before, some days ago
  for (let i = roll(4); i > 0; i--) {
    jest.setSystemTime(new Date(2026, 11, 28 - i * (1 + roll(8)), 10));
    const day = new Date().toLocaleDateString("sv");
    const ids = IDS[machine]!;
    const isEmpty = roll(4) === 0;
    const got = await cardio.start(
      isEmpty ? { empty: machine } : { id: ids[roll(ids.length)]! },
      day,
    );
    if (got.state !== "started") continue;
    jest.setSystemTime(Date.now() + (4 + roll(20)) * 60_000);
    const hurt = roll(5) === 0 ? AREAS[roll(AREAS.length)]! : null;
    await cardio.finish(got.uid, { feel: (["easy", "ok", "hard"] as const)[roll(3)]!, hurt });
  }
  jest.setSystemTime(new Date("2026-12-28T10:00:00"));
  if (seed % 3) {
    await body.addInjury({
      ...{ area: AREAS[roll(AREAS.length)]!, side: "left" },
      cleared: [null, "slowly", "yes"][roll(3)],
      from: { day: "2026-12-20", at: "2026-12-20T10:00:00.000Z" },
    } as never);
  }
  if (PLANS[machine] && seed % 4 === 3) await cardio.follow(PLANS[machine]!);
  const Open = () => {
    const navigation = useNavigation<{ navigate: (name: string, params?: object) => void }>();
    useEffect(() => navigation.navigate("Cardio", { machine }), [navigation]);
    return null;
  };
  drawScreen(Open, { Cardio }, { body, workout, cardio });
  await wait();
  const chips = () => screen.queryAllByRole("button", { name: /^\d+ min$/ });
  const names = chips().map((c) => String(c.props.accessibilityLabel));
  const lit = () =>
    chips()
      .filter((c) => c.props.accessibilityState?.selected)
      .map((c) => String(c.props.accessibilityLabel));
  const wrong: string[] = [];
  const check = async (tapped: string) => {
    const offer = await cardio.today(TODAY, machine);
    const min = offer.state === "offer" ? offer.min : null;
    if (names.length && (lit().length !== 1 || lit()[0] !== `${min} min`))
      wrong.push(`${tapped}: lit ${lit()} of ${names}, starts ${min}`);
    if (tapped !== "first" && lit()[0] !== tapped) wrong.push(`${tapped} doesn't light`);
  };
  await check("first");
  for (const name of names) {
    fireEvent.press(screen.getByRole("button", { name }));
    await wait();
    await check(name);
  }
  expect(wrong).toEqual([]);
});
