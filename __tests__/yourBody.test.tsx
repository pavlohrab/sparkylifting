import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { Path } from "react-native-svg";
import { MUSCLE_NAME } from "../src/catalog/labels";
import { byId, type Muscle, MUSCLES } from "../src/catalog/types";
import type { Body, Injury, Mark, Side } from "../src/core/body";
import { momentOf, musclesOf } from "../src/core/body";
import { stateOf } from "../src/core/bodyState";
import { dayPlan } from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import { Progress } from "../src/screens/Progress";
import { YourBody } from "../src/screens/YourBody";
import type { BodyServices } from "../src/services/bodyTypes";
import { mockBody } from "../src/services/mockBody";
import { BODY } from "../src/ui/bodyPaths";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const NOW = momentOf(new Date());
const past = { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" };
const injury = (area: Injury["area"], side: Side | null, parts: Partial<Injury> = {}): Injury => ({
  id: `injury-${area}-${side}`,
  area,
  side,
  cleared: null,
  from: past,
  to: null,
  ...parts,
});
const hurting = (muscle: Muscle): Mark => ({
  id: `mark-${muscle}`,
  muscle,
  kind: "hurt",
  from: past,
  to: null,
});

let services: BodyServices;
const read = () => services.read(NOW.day);
async function draw(start: Partial<Body> = {}, change: (real: BodyServices) => void = () => {}) {
  services = mockBody(start);
  change(services);
  drawScreen(YourBody, {}, { body: services });
  await moment();
  const layout = { x: 0, y: 0, width: 320, height: 276 };
  fireEvent(screen.getByTestId("body"), "layout", { nativeEvent: { layout } });
}
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
/** The one of the form, which stands after the sides of the injuries. */
const pressLast = async (name: string) => {
  fireEvent.press(screen.getAllByRole("button", { name }).at(-1)!);
  await moment();
};
/** Longer than a double tap. */
const pause = () => act(() => new Promise<void>((done) => setTimeout(done, 700)));
const marks = async () => (await read()).marks.map(({ muscle, kind }) => `${muscle} ${kind}`);
const injuries = async () => (await read()).injuries.map(({ area, side }) => `${area} ${side}`);

/** The color of one half of a region. The halves are the person's own left and right. */
const fill = (view: "front" | "back", muscle: Muscle, side: Side): string =>
  screen
    .UNSAFE_getAllByType(Path)
    .find((path) => path.props.testID === `${view} ${muscle} ${side}`)!.props.fill;
const PLAIN = "#d5e4ec";
const RED = "#e2382b";
const YELLOW = "#fbd13d";
const ORANGE = "#f5a03a";

/** Where the half is drawn: the start of each of its parts. */
const startsAt = (view: "front" | "back", muscle: Muscle, side: Side): number[] =>
  [
    ...screen
      .UNSAFE_getAllByType(Path)
      .find((path) => path.props.testID === `${view} ${muscle} ${side}`)!
      .props.d.matchAll(/M(-?[\d.]+)/g),
  ].map((match) => Number(match[1]));

describe("sides", () => {
  test("the person's left is on the right of the front, and on the left of the back", async () => {
    await draw();
    // The middle of the front figure is at 115 in the drawing, and of the back one at 411.
    for (const x of startsAt("front", "front-delts", "left")) expect(x).toBeGreaterThan(115);
    for (const x of startsAt("front", "front-delts", "right")) expect(x).toBeLessThan(115);
    for (const x of startsAt("back", "rear-delts", "left")) expect(x).toBeLessThan(411);
    for (const x of startsAt("back", "rear-delts", "right")) expect(x).toBeGreaterThan(411);
  });

  test("every half of an arm, leg or shoulder lies on its own side, and no part is lost", async () => {
    await draw();
    const areas = ["shoulder", "arm", "hip", "knee", "ankle"] as const;
    for (const view of ["front", "back"] as const) {
      const middle = view === "front" ? 115 : 411;
      for (const muscle of areas.flatMap(musclesOf)) {
        const whole = BODY[view].muscles[muscle];
        if (!whole) continue;
        const parts = (side: Side) => startsAt(view, muscle, side);
        expect(parts("left").length).toBeGreaterThan(0);
        expect(parts("left").length + parts("right").length).toBe(whole.split("M").length - 1);
        const onTheRight: Side = view === "front" ? "left" : "right";
        const other: Side = view === "front" ? "right" : "left";
        for (const x of parts(onTheRight)) expect(x).toBeGreaterThan(middle);
        for (const x of parts(other)) expect(x).toBeLessThan(middle);
      }
    }
  });

  test("a left shoulder injury colors only the left shoulder", async () => {
    await draw({ injuries: [injury("shoulder", "left")] });
    expect(fill("front", "front-delts", "left")).toBe(RED);
    expect(fill("back", "rear-delts", "left")).toBe(RED);
    expect(fill("front", "front-delts", "right")).toBe(PLAIN);
    expect(fill("back", "rear-delts", "right")).toBe(PLAIN);
    expect(screen.getByRole("button", { name: "Front Delts" })).toHaveAccessibilityValue({
      text: "Left: Injured",
    });
  });

  test("a mark has no side, so it colors both", async () => {
    await draw();
    await press("Front Delts");
    expect(fill("front", "front-delts", "left")).toBe(YELLOW);
    expect(fill("front", "front-delts", "right")).toBe(YELLOW);
  });

  test("a healed left shoulder shows only on the left as just healed", async () => {
    const to = { day: "2026-12-10", at: "2026-12-10T10:00:00.000Z" };
    await draw({ over: [injury("shoulder", "left", { to })] });
    expect(fill("front", "front-delts", "left")).toBe(YELLOW);
    expect(fill("front", "front-delts", "right")).toBe(PLAIN);
    expect(screen.getByText("Your left shoulder has just healed.")).toBeTruthy();
  });

  test("a muscle that isn't rested has its color", async () => {
    await draw({ tired: { chest: { daysLeft: 1, from: "Push" } } });
    expect(fill("front", "chest", "left")).toBe(ORANGE);
    expect(screen.getByText("Worked in Push. They should be ready tomorrow.")).toBeTruthy();
  });
});

describe("marks", () => {
  test("a tap marks sore and a second tap takes it off", async () => {
    await draw();
    await press("Chest");
    expect(await marks()).toEqual(["chest sore"]);
    expect(screen.getByText("Chest marked as sore.")).toBeTruthy();
    await press("Chest");
    expect(await marks()).toEqual([]);
    expect(screen.getByText("Chest mark removed.")).toBeTruthy();
    // Set and taken off on one day, so nothing has healed
    expect(stateOf("chest", await read(), NOW.day)).toBeNull();
    expect(fill("front", "chest", "left")).toBe(PLAIN);
  });

  test("a tap under It hurts here marks hurt", async () => {
    await draw();
    await press("It hurts here");
    await press("Chest");
    expect(await marks()).toEqual(["chest hurt"]);
    expect(fill("front", "chest", "left")).toBe(RED);
    expect(
      screen.getByText(
        "If it hurts for more than a week or comes back, have it checked. Dark urine, or pain and weakness much worse than you expect, needs a doctor today.",
      ),
    ).toBeTruthy();
  });

  test("Undo takes a new mark back, and brings a removed one back", async () => {
    await draw();
    await press("Chest");
    await press("Undo");
    expect(await marks()).toEqual([]);
    await press("Chest");
    await press("Chest");
    await press("Undo");
    expect(await marks()).toEqual(["chest sore"]);
    expect(fill("front", "chest", "left")).toBe(YELLOW);
  });

  test("two quick taps mark and then take off", async () => {
    await draw();
    fireEvent.press(screen.getByRole("button", { name: "Chest" }));
    fireEvent.press(screen.getByRole("button", { name: "Chest" }));
    await moment();
    expect(await marks()).toEqual([]);
  });

  test("a muscle whose pain is over shows as just healed", async () => {
    await draw({ marks: [hurting("chest")] });
    await press("It hurts here");
    await press("Chest");
    expect(await marks()).toEqual([]);
    expect(fill("front", "chest", "left")).toBe(YELLOW);
    expect(screen.getByText("Your chest has just healed.")).toBeTruthy();
  });

  test.each([
    ["lower-back", "Lower Back"],
    ["forearms", "Forearms, front"],
    ["rotator-cuff", "Rotator Cuff"],
    ["serratus", "Serratus Anterior"],
    ["side-delts", "Side Delts"],
    ["hip-flexors", "Hip Flexors"],
    ["neck", "Neck"],
  ] as const)("%s can be marked, seen and cleared", async (muscle, name) => {
    await draw();
    await press(new RegExp(`^${name}`));
    expect(await marks()).toEqual([`${muscle} sore`]);
    const shown = screen.getByRole("button", { name: new RegExp(`^${name}`) });
    expect(
      shown.props.accessibilityState?.selected || shown.props.accessibilityValue?.text,
    ).toBeTruthy();
    await press(new RegExp(`^${name}`));
    expect(await marks()).toEqual([]);
  });

  test("every mark can be taken off here", async () => {
    await draw({ marks: MUSCLES.map(hurting) });
    await press("It hurts here");
    const buttons = () =>
      screen
        .getAllByRole("button")
        .filter((b) => b.props.accessibilityValue?.text || b.props.accessibilityState?.selected)
        .filter((b) => !/here$/.test(b.props.accessibilityLabel));
    for (let i = 0; i < MUSCLES.length && (await marks()).length; i++) {
      const left = (await read()).marks.map((mark) => mark.muscle);
      const next = buttons().find((b) =>
        left.some((m) => b.props.accessibilityLabel.split(/[,:]/)[0] === MUSCLE_NAME[m]),
      );
      fireEvent.press(next!);
      await moment();
    }
    expect(await marks()).toEqual([]);
  }, 30_000);

  test("a mark that can't be saved says so and doesn't show", async () => {
    await draw({}, (real) => {
      real.mark = () => Promise.reject(new Error("full"));
    });
    await press("Chest");
    expect(screen.getByText("That couldn’t be saved. Try again.")).toBeTruthy();
    expect(fill("front", "chest", "left")).toBe(PLAIN);
    expect(screen.queryByText("Chest marked as sore.")).toBeNull();
  });

  test("a body that can't be read shows no figure", async () => {
    services = mockBody();
    services.read = () => Promise.reject(new Error("broken"));
    drawScreen(YourBody, {}, { body: services });
    await moment();
    expect(screen.getByText("Your body couldn’t be read. Go back and try again.")).toBeTruthy();
    expect(screen.queryByTestId("body")).toBeNull();
  });

  test("marks that can't be read are named until the person marked them again", async () => {
    let lost = 1;
    await draw({}, (real) => {
      real.unreadable = async () => lost;
      real.seenUnreadable = async () => {
        lost = 0;
      };
    });
    const text = "Some marks or injuries couldn’t be read. Mark them again.";
    expect(screen.getByText(text)).toBeTruthy();
    await press("I marked them again");
    expect(screen.queryByText(text)).toBeNull();
  });

  test("a mark on an injured muscle shows as a chip and can be taken off there", async () => {
    await draw({ injuries: [injury("shoulder", "right")] });
    await press("Front Delts");
    await press("Front Delts: sore");
    expect(await marks()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Front Delts: sore" })).toBeNull();
  });

  test("coming back to the app reads the body again", async () => {
    const listen = jest.spyOn(AppState, "addEventListener");
    listen.mockClear();
    let reads = 0;
    await draw({}, (real) => {
      const { read } = real;
      real.read = (today) => {
        reads += 1;
        return read(today);
      };
    });
    const before = reads;
    for (const [, change] of listen.mock.calls) {
      await act(async () => (change as (state: AppStateStatus) => void)("active"));
    }
    await moment();
    expect(reads).toBeGreaterThan(before);
  });
});

const sheet = () => within(screen.getByTestId("sheet"));
const openInjuries = () =>
  press(/^(Injury,|Left [a-z ]+,|Right [a-z ]+,|Left [a-z ]+ and .*,|Knee,)/);

describe("injuries", () => {
  test.each(["Shoulder", "Elbow or hand"])("%s needs a side", async (place) => {
    await draw();
    await openInjuries();
    await press(place);
    expect(screen.getByRole("button", { name: "Choose a side" })).toBeDisabled();
    await press("Left");
    await press("Add this injury");
    expect(await injuries()).toEqual([`${place === "Shoulder" ? "shoulder" : "arm"} left`]);
  });

  test("a left shoulder injury is saved on the left and shown there", async () => {
    await draw();
    await openInjuries();
    await press("Shoulder");
    await press("Left");
    await press("Add this injury");
    expect(await injuries()).toEqual(["shoulder left"]);
    expect(sheet().getByText("Left shoulder")).toBeTruthy();
    expect(fill("front", "front-delts", "left")).toBe(RED);
    expect(fill("front", "front-delts", "right")).toBe(PLAIN);
  });

  test.each([
    ["Hip or groin", "hip"],
    ["Knee", "knee"],
    ["Ankle or foot", "ankle"],
  ])("%s asks for the side and can be saved without one", async (place, area) => {
    await draw();
    await openInjuries();
    await press(place);
    expect(screen.getByText("Which side?")).toBeTruthy();
    await press("Add this injury");
    expect(await injuries()).toEqual([`${area} null`]);
  });

  test("closing the form saves nothing", async () => {
    await draw();
    await openInjuries();
    await press("Shoulder");
    await press("Left");
    await press("Close");
    expect(await injuries()).toEqual([]);
  });

  test("a side can be corrected", async () => {
    await draw({ injuries: [injury("shoulder", "right")] });
    await openInjuries();
    await press("Left shoulder");
    expect(await injuries()).toEqual(["shoulder left"]);
    expect(fill("front", "front-delts", "left")).toBe(RED);
    expect(fill("front", "front-delts", "right")).toBe(PLAIN);
  });

  test("a side can't be changed onto the other injury, so neither one goes", async () => {
    await draw({ injuries: [injury("shoulder", "left"), injury("shoulder", "right")] });
    await openInjuries();
    for (const button of screen.getAllByRole("button", { name: /^(Left|Right) shoulder$/ }))
      expect(
        button.props.accessibilityState.disabled || button.props.accessibilityState.selected,
      ).toBe(true);
  });

  test("left and right stand side by side, and each has its own It is healed", async () => {
    await draw({ injuries: [injury("shoulder", "left"), injury("shoulder", "right")] });
    await openInjuries();
    expect(screen.getByRole("button", { name: "Your right shoulder is healed" })).toBeTruthy();
    await press("Your left shoulder is healed");
    expect(await injuries()).toEqual(["shoulder right"]);
    expect(screen.getByText("Good. The first time back is lighter.")).toBeTruthy();
    expect(fill("front", "front-delts", "right")).toBe(RED);
    expect(fill("front", "front-delts", "left")).not.toBe(RED);
    await press("Undo");
    expect((await injuries()).sort()).toEqual(["shoulder left", "shoulder right"]);
  });

  test("an overhead press stays out until the last shoulder is healed, then is lighter until trained", async () => {
    const overhead = routineExercise(byId("barbell-overhead-press")!);
    const kindIn = (body: Body) =>
      dayPlan(
        { id: "r", name: "Push", folder: null, sport: "lift", exercises: [overhead] },
        body,
        NOW.day,
        { "barbell-overhead-press": [{ kg: 40, reps: 8, seconds: null }] },
        [],
      ).items[0]!.kind;
    await draw({ injuries: [injury("shoulder", "left"), injury("shoulder", "right")] });
    await openInjuries();
    await press("Your left shoulder is healed");
    expect(kindIn(await read())).toBe("out");
    await pause();
    await press("Your right shoulder is healed");
    const healed = await read();
    expect(kindIn(healed)).toBe("light");
    const later = new Date(Date.now() + 60_000).toISOString();
    expect(
      kindIn({
        ...healed,
        trained: { "barbell-overhead-press": later },
        trainedMuscles: { "front-delts": later, "side-delts": later, triceps: later },
      }),
    ).toBe("planned");
  });

  test("one that was added by mistake is only removed", async () => {
    await draw();
    await openInjuries();
    await press("Shoulder");
    await press("Left");
    await press("Add this injury");
    await press("Your left shoulder is healed");
    expect(screen.getByText("Injury removed.")).toBeTruthy();
    expect(await injuries()).toEqual([]);
  });

  test("Add another injury adds a second one", async () => {
    await draw({ injuries: [injury("shoulder", "left")] });
    await openInjuries();
    await press("Add another injury");
    await press("Knee");
    await pressLast("Right");
    await press("Add this injury");
    expect((await injuries()).sort()).toEqual(["knee right", "shoulder left"]);
  });

  test("a side for an injury without one is set on it, not added", async () => {
    await draw({ injuries: [injury("knee", null)] });
    await openInjuries();
    await press("Add another injury");
    await press("Knee");
    await pressLast("Left");
    await press("Add this injury");
    expect(await injuries()).toEqual(["knee left"]);
  });

  test("an injury that can't be saved says so and stays in the form", async () => {
    await draw({}, (real) => {
      real.addInjury = () => Promise.reject(new Error("full"));
    });
    await openInjuries();
    await press("Shoulder");
    await press("Left");
    await press("Add this injury");
    expect(screen.getByText("That couldn’t be saved. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add this injury" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Your left shoulder is healed" })).toBeNull();
    expect(fill("front", "front-delts", "left")).toBe(PLAIN);
  });

  test("a second quick tap on It is healed keeps the Undo of the first", async () => {
    await draw({ injuries: [injury("shoulder", "left"), injury("shoulder", "right")] });
    await openInjuries();
    const healed = screen.getByRole("button", { name: "Your left shoulder is healed" });
    fireEvent.press(healed);
    fireEvent.press(healed);
    await moment();
    await press("Undo");
    expect((await injuries()).sort()).toEqual(["shoulder left", "shoulder right"]);
  });

  test("a double tap on It is healed doesn't heal the injury that moves up", async () => {
    await draw({ injuries: [injury("shoulder", "left"), injury("shoulder", "right")] });
    await openInjuries();
    await press("Your left shoulder is healed");
    await press("Your right shoulder is healed");
    expect(await injuries()).toEqual(["shoulder right"]);
    await pause();
    await press("Your right shoulder is healed");
    expect(await injuries()).toEqual([]);
  });

  test("adding a side that is injured already keeps the injury without a side", async () => {
    await draw({ injuries: [injury("knee", "left"), injury("knee", null)] });
    await openInjuries();
    await press("Add another injury");
    await press("Knee");
    await pressLast("Left");
    await press("Add this injury");
    expect((await injuries()).sort()).toEqual(["knee left", "knee null"]);
  });

  test("a heal that can't be saved leaves the injury", async () => {
    await draw({ injuries: [injury("shoulder", "left")] }, (real) => {
      real.healed = () => Promise.reject(new Error("full"));
    });
    await openInjuries();
    await press("Your left shoulder is healed");
    expect(screen.getByText("That couldn’t be saved. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Your left shoulder is healed" })).toBeTruthy();
  });
});

test("Progress leads to Your body", async () => {
  drawScreen(Progress, { YourBody });
  await moment();
  await press("Your body");
  expect(screen.getByRole("header", { name: "Your body today" })).toBeTruthy();
});
