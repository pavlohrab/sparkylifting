import type { ViewStyle } from "react-native";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { BackHandler, Dimensions, StyleSheet, Text } from "react-native";
import { byId } from "../src/catalog/types";
import type { Body } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Builder } from "../src/screens/Builder";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import type { RoutineServices } from "../src/services/routinesTypes";
import { openStore } from "../src/services/store/openStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

type Lifting = Extract<Routine, { sport: "lift" }>;
const INJURED: Partial<Body> = {
  injuries: [
    {
      id: "injury-1",
      area: "shoulder",
      side: "left",
      cleared: null,
      from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
      to: null,
    },
  ],
};
const PRESS = "barbell-bench-press";
const CURL = "barbell-curl";
const lifting = (id: string, name: string, folder: string | null = null): Lifting => ({
  id,
  name,
  folder,
  sport: "lift",
  exercises: [PRESS, CURL].map((each) => routineExercise(byId(each)!)),
});
const EMPTY = "You have no routines yet.";
/** On Train with routines and without. */
const ALWAYS = ["Something else today", "Start an empty workout"];
const BIG = { fontScale: 2, width: 320, height: 640, scale: 2 };
const USUAL = { fontScale: 1, width: 412, height: 915, scale: 2 };

let routines: RoutineServices;
const start = async (given: Parameters<typeof mockRoutines>[0] = {}, body?: Partial<Body>) => {
  routines = mockRoutines(given);
  await draw(body);
};
const draw = async (body?: Partial<Body>) => {
  const others = { Builder, ChooseExercise: () => <Text>Choose</Text> };
  drawScreen(Train, others, { routines, body: mockBody(body) });
  await moment();
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** A chip is a button, and one of the tabs is a tab. */
const pick = (name: string) => fireEvent.press(screen.queryByRole("tab", { name }) ?? button(name));
const go = async (name: string | RegExp) => {
  fireEvent.press(button(name));
  await moment();
};
const words = () => screen.getAllByText(/./).map(({ props }) => [props.children].flat().join(""));
/** The names of the exercises in the builder, from the top. */
const names = () =>
  within(screen.getByTestId("exercises"))
    .queryAllByTestId("name")
    .map(({ props }) => props.children);
const builderIsOpen = (title: string) =>
  expect(screen.getByRole("header", { name: title })).toBeTruthy();
const nameField = () => screen.getByLabelText("Routine name").props.value;
const window = (size: typeof BIG) => act(() => Dimensions.set({ window: size, screen: size }));

/** Takes the phone's Back button. The function presses it. */
function phoneBack() {
  const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    listeners.unshift(listener);
    return { remove: () => listeners.splice(listeners.indexOf(listener), 1) };
  });
  return async () => {
    act(() => {
      listeners.some((listener) => listener({ type: "hardwareBackPress", timeStamp: 0 }));
    });
    await moment();
  };
}

const before = Dimensions.get("window");
beforeEach(() => window(USUAL));
afterEach(() => {
  window(before as typeof BIG);
  jest.restoreAllMocks();
});

describe("New routine", () => {
  const open = async (way: string) => {
    await start();
    await go("New routine");
    await go(way);
  };

  test("has five ways to start, and says nothing of SparkyFitness", async () => {
    await start();
    await go("New routine");
    const ways = within(screen.getByTestId("ways")).getAllByRole("button");
    expect(ways.map(({ props }) => props.accessibilityLabel)).toEqual([
      "Use a ready-made plan",
      "Choose muscles and time",
      "Compound lifts, You need a gym for these.",
      "Import a plan",
      "Start with an empty routine",
    ]);
    expect(words().join("\n")).not.toMatch(/SparkyFitness/);
  });

  test("Choose muscles and time opens the builder with the built routine", async () => {
    await open("Choose muscles and time");
    ["Chest", "Lats", "Biceps"].forEach(pick);
    pick("45 min");
    await go("Make the routine");
    builderIsOpen("New routine");
    expect(nameField()).toBe("Chest, lats and biceps");
    expect(names()).toEqual(expect.arrayContaining(["Barbell Bench Press", "Lat Pulldown"]));
    expect(screen.queryByText(/didn’t fit|found no/)).toBeNull();
    expect(await routines.list()).toEqual([]);
  });

  test("the two bodies leave room for all three questions", async () => {
    window({ width: 412, height: 915, scale: 2.625, fontScale: 1 });
    await open("Choose muscles and time");
    const place = StyleSheet.flatten(screen.getByTestId("figures").props.style) as ViewStyle;
    // The bodies are 535 wide and 462 high, and 200 is what the three questions leave them
    expect((Number(place.maxWidth) * 462) / 535).toBeLessThanOrEqual(200);
  });

  test("names the muscles without time", async () => {
    await open("Choose muscles and time");
    ["Chest", "Lats", "Upper Back", "Biceps", "Quads"].forEach(pick);
    pick("30 min");
    await go("Make the routine");
    expect(names()).toEqual(["Barbell Bench Press", "Lat Pulldown", "Cable Seated Row"]);
    expect(screen.getByText("Biceps and quads didn’t fit in 30 minutes.")).toBeTruthy();
  });

  test("names the muscles that have no exercise for the equipment", async () => {
    await open("Choose muscles and time");
    ["Chest", "Lats", "Biceps"].forEach(pick);
    pick("No equipment");
    await go("Make the routine");
    expect(names()).toContain("Push-Up");
    expect(
      screen.getByText("We found no exercise for lats and biceps without equipment."),
    ).toBeTruthy();
  });

  test("stays open when no exercise fits, and says why until something changes", async () => {
    await open("Choose muscles and time");
    pick("Lats");
    pick("No equipment");
    await go("Make the routine");
    const why = "We found no exercise for lats without equipment.";
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.queryByLabelText("Routine name")).toBeNull();
    expect(await routines.drafts()).toEqual([]);
    pick("Gym");
    expect(screen.queryByText(why)).toBeNull();
    await go("Make the routine");
    builderIsOpen("New routine");
  });

  test("Fewest sets takes the sets that the muscles need", async () => {
    await open("Choose muscles and time");
    ["Chest", "Quads"].forEach(pick);
    expect(screen.queryByText(/twice a week/)).toBeNull();
    pick("Fewest sets");
    expect(screen.getByText(/twice a week/)).toBeTruthy();
    await go("Make the routine");
    const [draft] = (await routines.drafts()) as Lifting[];
    expect(draft!.exercises.map(({ sets }) => sets)).toEqual([2, 2]);
  });

  test.each([
    [["Chest", "Lats", "Biceps"], "45 min", "No equipment", "Chest"],
    [
      ["Biceps", "Triceps", "Chest", "Lats", "Upper Back", "Front Delts"],
      "60 min",
      "Gym",
      "Upper body",
    ],
    [["Quads", "Chest", "Lats", "Biceps", "Calves", "Abs"], "Fewest sets", "Gym", "Whole body"],
    [
      ["Quads", "Glutes", "Hamstrings", "Calves", "Abs", "Lower Back"],
      "Fewest sets",
      "Gym",
      "Lower body",
    ],
    [
      ["Chest", "Lats", "Biceps", "Triceps", "Abs", "Lower Back"],
      "Fewest sets",
      "Gym",
      "Upper body",
    ],
    [["Abs", "Obliques", "Lower Back"], "Fewest sets", "Gym", "Core"],
  ])("%s in %s with %s is called %s", async (muscles, time, kit, name) => {
    await open("Choose muscles and time");
    fireEvent(screen.getByTestId("body"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 380, height: 330 } },
    });
    // Some muscles have no chip, so each one is chosen on the body.
    // One that is on the front and on the back says which side it is.
    muscles.forEach((muscle) =>
      fireEvent.press(
        screen.getAllByRole("button", { name: new RegExp(`^${muscle}(, front)?$`) })[0]!,
      ),
    );
    pick(time);
    pick(kit);
    await go("Make the routine");
    expect(nameField()).toBe(name);
  });

  test("needs a muscle, from the body or by its name", async () => {
    await open("Choose muscles and time");
    expect(button("Choose a muscle first")).toBeDisabled();
    fireEvent(screen.getByTestId("body"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 380, height: 330 } },
    });
    // The one on the body comes before its name.
    fireEvent.press(screen.getAllByRole("button", { name: "Quads" })[0]!);
    const chips = within(screen.getByTestId("muscles"));
    expect(chips.getByRole("button", { name: "Quads" })).toBeSelected();
    fireEvent.press(chips.getByRole("button", { name: "Quads" }));
    expect(button("Choose a muscle first")).toBeDisabled();
  });

  test("Compound lifts opens the builder with compound lifts only", async () => {
    await open("Compound lifts, You need a gym for these.");
    pick("Upper body");
    pick("60 min");
    await go("Make the routine");
    expect(nameField()).toBe("Upper body");
    const [draft] = (await routines.drafts()) as Lifting[];
    const lifts = draft!.exercises.map(({ catalogId }) => byId(catalogId!)!);
    expect(names()).toEqual(lifts.map(({ name }) => name));
    expect(lifts.length).toBeGreaterThan(3);
    expect(lifts.every(({ mechanic }) => mechanic === "compound")).toBe(true);
    expect(await routines.list()).toEqual([]);
  });

  test("Compound lifts has no press over the head for an injured shoulder", async () => {
    const press = () => screen.queryByText(byId("dumbbell-shoulder-press")!.name);
    const compound = async (body?: Partial<Body>) => {
      await start({}, body);
      await go("New routine");
      await go("Compound lifts, You need a gym for these.");
      pick("Upper body");
    };
    await compound();
    expect(press()).toBeTruthy();
    screen.unmount();
    await compound(INJURED);
    expect(press()).toBeNull();
  });

  test.each(["45 min", "Fewest sets"])(
    "in %s it says which muscles an injury leaves without an exercise",
    async (time) => {
      await start({}, INJURED);
      await go("New routine");
      await go("Choose muscles and time");
      ["Front Delts", "Side Delts"].forEach(pick);
      pick(time);
      await go("Make the routine");
      const why = "Nothing for front delts and side delts while your left shoulder is injured.";
      expect(screen.getByText(why)).toBeTruthy();
      pick("Chest");
      expect(screen.queryByText(why)).toBeNull();
      await go("Make the routine");
      expect(nameField()).toBe("Chest");
      expect(names()).toContain("Barbell Bench Press");
      expect(names()).not.toContain(byId("dumbbell-shoulder-press")!.name);
      expect(screen.getByText(why)).toBeTruthy();
    },
  );

  test("says that a muscle hurts, apart from what the equipment can't do", async () => {
    const from = { day: "2026-12-27", at: "2026-12-27T10:00:00.000Z" };
    await start({}, { marks: [{ id: "mark-1", muscle: "chest", kind: "hurt", from, to: null }] });
    await go("New routine");
    await go("Choose muscles and time");
    ["Chest", "Biceps"].forEach(pick);
    pick("No equipment");
    await go("Make the routine");
    const why =
      "We found no exercise for biceps without equipment. Nothing for chest while your chest hurts.";
    expect(screen.getByText(why)).toBeTruthy();
  });

  test("Start with an empty routine opens an empty builder and leaves nothing behind", async () => {
    await open("Start with an empty routine");
    builderIsOpen("New routine");
    expect(nameField()).toBe("");
    expect(names()).toEqual([]);
    await go("Close");
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(await routines.drafts()).toEqual([]);
  });

  describe.each(["the phone", "the arrow"])("Back on %s", (where) => {
    const COMPOUND = "Compound lifts, You need a gym for these.";
    test.each([
      ["Choose muscles and time", ["Chest", "60 min", "Dumbbells"]],
      [COMPOUND, ["Upper body", "60 min"]],
    ])("goes from %s to New routine, and then to Train", async (way, chosen) => {
      const onPhone = phoneBack();
      const back = where === "the phone" ? onPhone : () => go("Back");
      await open(way);
      chosen.forEach(pick);
      await back();
      expect(screen.getByTestId("ways")).toBeTruthy();
      expect(screen.queryByText("How long")).toBeNull();

      await go(way);
      chosen.forEach((name) => expect(screen.getByLabelText(name)).toBeSelected());
      await back();
      expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
      await onPhone();
      expect(screen.queryByTestId("ways")).toBeNull();
      expect(words()).toEqual(["Train", EMPTY, "New routine", "Ready-made plans", ...ALWAYS]);
    });
  });

  test("Close on a question goes to Train at once", async () => {
    await open("Choose muscles and time");
    await go("Close");
    expect(words()).toEqual(["Train", EMPTY, "New routine", "Ready-made plans", ...ALWAYS]);
  });

  test("a saved one stands on Train", async () => {
    await open("Compound lifts, You need a gym for these.");
    await go("Make the routine");
    await go("Save");
    expect(button(/^Whole body, \d exercises, about \d+ min$/)).toBeTruthy();
    expect(screen.queryByText("Not saved yet.")).toBeNull();
  });
});

describe("Train", () => {
  test("with nothing saved has one sentence and four buttons", async () => {
    await start();
    expect(words()).toEqual(["Train", EMPTY, "New routine", "Ready-made plans", ...ALWAYS]);
    expect(screen.getAllByRole("button")).toHaveLength(4);
  });

  test("shows the routines in their folders, and those without one below", async () => {
    const saved = [
      lifting("a", "Arms"),
      lifting("p", "Push", "Gym"),
      lifting("f", "Floor", "Home"),
    ];
    await start({ routines: [...saved, lifting("l", "Legs", "Gym")] });
    const about = "2 exercises, about 15 min";
    expect(words()).toEqual(
      ["Train", "Routines", "New routine"].concat(
        ["Gym", "Legs", about, "Start", "Push", about, "Start"],
        ["Home", "Floor", about, "Start"],
        ["Arms", about, "Start"],
        ALWAYS,
      ),
    );
    expect(screen.queryByText(/SparkyFitness/)).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Start / })).toHaveLength(5);
  });

  test("a saved routine opens in the builder", async () => {
    await start({ routines: [lifting("p", "Push")] });
    await go(/^Push, /);
    builderIsOpen("Edit routine");
    expect(nameField()).toBe("Push");
  });

  test("a routine with unsaved changes says so, and opens with them", async () => {
    const changed = { ...lifting("p", "Push"), exercises: lifting("p", "").exercises.slice(1) };
    await start({ routines: [lifting("p", "Push")], drafts: [changed] });
    expect(screen.getAllByRole("button", { name: /^Push/ })).toHaveLength(1);
    await go("Push, Not saved yet.");
    builderIsOpen("Edit routine");
    expect(names()).toEqual(["Barbell Curl"]);
  });

  test("a new routine that was never saved stands there with its name or without", async () => {
    await start({ drafts: [lifting("a", ""), lifting("b", "Back", "Gym")] });
    expect(button("Back, Not saved yet.")).toBeTruthy();
    await go("New routine, Not saved yet.");
    builderIsOpen("New routine");
    expect(names()).toEqual(["Barbell Bench Press", "Barbell Curl"]);
  });

  test("a new routine that was never saved can be deleted, with Undo", async () => {
    await start({ drafts: [lifting("a", "")] });
    await go("More for New routine");
    await go("Delete");
    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(await routines.drafts()).toEqual([]);
    await go("Undo");
    expect(button("New routine, Not saved yet.")).toBeTruthy();
    expect(await routines.drafts()).toEqual([lifting("a", "")]);
  });

  test("the menu of a saved routine changes and deletes it, with Undo", async () => {
    const draft = lifting("p", "Pushes");
    await start({ routines: [lifting("p", "Push")], drafts: [draft] });
    await go("More for Push");
    await go("Change");
    builderIsOpen("Edit routine");
    await go("Close");
    await go("Discard changes");
    await routines.keepDraft(draft);
    await go("More for Push");
    await go("Delete");
    expect(await routines.list()).toEqual([]);
    expect(screen.getByText("Routine deleted.")).toBeTruthy();
    expect(screen.getByText(EMPTY)).toBeTruthy();
    await go("Undo");
    expect(button("Push, Not saved yet.")).toBeTruthy();
    expect(await routines.drafts()).toEqual([draft]);
  });

  test("says when it can't delete, and the routine stays", async () => {
    await start({ routines: [lifting("p", "Push")] });
    routines.remove = () => Promise.reject(new Error("disk full"));
    await go("More for Push");
    await go("Delete");
    expect(screen.getByText("The routine couldn’t be deleted. Try again.")).toBeTruthy();
    expect(button(/^Push, /)).toBeTruthy();
  });

  test("Undo after deleting in the builder brings the routine back on Train", async () => {
    await start({ routines: [lifting("p", "Push")] });
    await go(/^Push, /);
    await go("Delete routine");
    await go("Delete");
    expect(screen.getByText(EMPTY)).toBeTruthy();
    await go("Undo");
    expect(button(/^Push, /)).toBeTruthy();
  });

  test("reads nothing while the builder is in front", async () => {
    await start({ routines: [lifting("p", "Push")] });
    await go(/^Push, /);
    const list = jest.spyOn(routines, "list");
    fireEvent.changeText(screen.getByLabelText("Routine name"), "Pushes");
    await moment();
    expect(await routines.drafts()).toHaveLength(1);
    expect(list).not.toHaveBeenCalled();
  });

  test("a slow old answer doesn't come over a newer one", async () => {
    await start();
    const { list } = routines;
    let answer: (old: Routine[]) => void = () => {};
    routines.list = () => new Promise((done) => (answer = done));
    await act(() => routines.keepDraft(lifting("a", "Arms")));
    routines.list = list;
    await act(() => routines.save(lifting("a", "Arms")));
    await moment();
    await act(async () => answer([]));
    await moment();
    expect(button(/^Arms, 2 exercises/)).toBeTruthy();
  });

  test("reads the routines again after it couldn't", async () => {
    routines = mockRoutines({ routines: [lifting("p", "Push")] });
    const { list } = routines;
    routines.list = () => Promise.reject(new Error("broken"));
    await draw();
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.getByText("The routines couldn’t be opened.")).toBeTruthy();
    routines.list = list;
    await go("Try again");
    expect(button(/^Push, /)).toBeTruthy();
  });

  test("shows a new draft of the live store too, and forgets it with the builder", async () => {
    const db = createRawTestDb();
    routines = liveRoutines(await openStore(db));
    await draw();
    await go("New routine");
    await go("Start with an empty routine");
    fireEvent.changeText(screen.getByLabelText("Routine name"), "Back");
    fireEvent.changeText(screen.getByLabelText("Routine name"), "");
    await go("Close");
    expect(screen.getByText(EMPTY)).toBeTruthy();
    await act(() => routines.keepDraft(lifting("a", "Back")));
    await moment();
    expect(button("Back, Not saved yet.")).toBeTruthy();
    screen.unmount();
    db.close();
  });
});

describe.each([USUAL, BIG])("the buttons on a screen of $width with text $fontScale", (size) => {
  const heights = () =>
    screen.getAllByRole("button").map((each) => {
      const { minHeight, height } = StyleSheet.flatten(each.props.style);
      return [each.props.accessibilityLabel, Math.max(minHeight ?? 0, height ?? 0)];
    });
  const tooSmall = (own: RegExp) =>
    heights().filter(([label, height]) => own.test(label) && height < 48);

  test("are at least 48 high", async () => {
    window(size);
    await start({ routines: [lifting("p", "Push")] });
    expect(heights().map(([label]) => label)).toHaveLength(6);
    expect(tooSmall(/./)).toEqual([]);
    await go("More for Push");
    expect(tooSmall(/Change|Delete/)).toEqual([]);
    await go("Close");
    await go("New routine");
    expect(tooSmall(/muscles|Compound|empty/)).toEqual([]);
  });

  test("take touches on 48 in the questions too", async () => {
    window(size);
    await start();
    await go("New routine");
    await go("Choose muscles and time");
    const all = [...screen.getAllByRole("button"), ...screen.queryAllByRole("tab")];
    const small = all.filter(({ props }) => {
      const { minHeight = 0 } = StyleSheet.flatten(props.style);
      const { top = 0, bottom = 0 } = props.hitSlop ?? {};
      return props.accessibilityLabel !== "Close" && minHeight + top + bottom < 48;
    });
    expect(small.map(({ props }) => props.accessibilityLabel)).toEqual([]);
  });

  test("have room for their words", async () => {
    window(size);
    await start();
    await go("New routine");
    await go("Choose muscles and time");
    // Side by side, the longest words don't fit in large text.
    expect(screen.queryAllByRole("tab")).toHaveLength(size === BIG ? 0 : 7);
    expect(screen.getByLabelText("45 min")).toBeSelected();
    expect(screen.getByLabelText("Gym")).toBeSelected();
  });
});
