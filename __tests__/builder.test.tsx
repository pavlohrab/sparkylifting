import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  DeviceEventEmitter,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from "react-native";
import { GestureHandlerRootView, type PanGesture } from "react-native-gesture-handler";
import {
  createGestureController,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { byId, CATALOG } from "../src/catalog/types";
import { type Body, NO_BODY } from "../src/core/body";
import { toggleSuperset } from "../src/core/draft";
import { similar } from "../src/core/similar";
import {
  type OwnExercise,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../src/core/routineTypes";
import { addLog } from "../src/log";
import type { LiftingStackParamList } from "../src/navigation";
import { Builder } from "../src/screens/Builder";
import { liveExercises } from "../src/services/liveExercises";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockServices } from "../src/services/mockServices";
import type { RoutineServices } from "../src/services/routinesTypes";
import { openStore } from "../src/services/store/openStore";
import { type LiftingServices, ServicesContext } from "../src/services/types";
import { BehindSheet, SheetHost } from "../src/ui/Sheet";
import { ToastProvider } from "../src/ui/Toast";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
/** Called each time that one is drawn. */
const mockMuscle = jest.fn();
const mockImage = jest.fn();
jest.mock("react-native-svg", () => {
  const real = jest.requireActual("react-native-svg");
  const Path = (props: { testID?: string }) => {
    // The body has names on its regions, an icon has none.
    if (props.testID) mockMuscle();
    return <real.Path {...props} />;
  };
  return { ...real, __esModule: true, Path };
});
jest.mock("expo-image", () => {
  const real = jest.requireActual("expo-image");
  const Image = (props: object) => {
    mockImage();
    return <real.Image {...props} />;
  };
  return { ...real, Image };
});
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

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
const RAISE = "dumbbell-lateral-raise";
const CURL = "barbell-curl";
const BOARD: OwnExercise = {
  id: "own-1",
  name: "Board Press",
  muscles: { main: ["chest"], helping: [] },
  equipment: [],
  metric: "weight",
};

const lift = (id: string) => routineExercise(byId(id)!);
const nameOf = (id: string) => byId(id)!.name;
type Lifting = Extract<Routine, { sport: "lift" }>;
const routine = (exercises: RoutineExercise[], more: Partial<Lifting> = {}): Lifting => ({
  id: "push",
  name: "Push",
  folder: null,
  sport: "lift",
  exercises,
  ...more,
});
const PUSH = routine([lift(PRESS), lift(RAISE), lift(CURL)]);

/** What the stand-in for ChooseExercise brings back. */
let brings: RoutineExercise[] = [];
/** What ChooseExercise was opened with. */
let chosen: LiftingStackParamList["ChooseExercise"] | null = null;
let params: LiftingStackParamList["Builder"];
let services: LiftingServices;

const Stack = createNativeStackNavigator<LiftingStackParamList>();
function Home({ navigation }: any) {
  return <Text onPress={() => navigation.navigate("Builder", params)}>Home</Text>;
}
function Choose({ navigation, route }: any) {
  const back = () => {
    chosen = route.params;
    navigation.popTo(route.params.returnTo, { added: structuredClone(brings) }, { merge: true });
  };
  return <Text onPress={back}>Bring</Text>;
}
const Page = ({ navigation, route }: any) => (
  <Text onPress={navigation.goBack}>{`Page of ${route.params.id}`}</Text>
);

const settle = () => act(() => new Promise((done) => setTimeout(done, 50)));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const go = async (name: string | RegExp) => {
  fireEvent.press(button(name));
  await settle();
};
const nameField = () => screen.getByLabelText("Routine name");
const type = (text: string) => fireEvent.changeText(nameField(), text);
const row = (id: string) => new RegExp(`^${nameOf(id)}, `);
/** The names of the exercises, from the top. */
const names = () =>
  within(screen.getByTestId("exercises"))
    .queryAllByTestId("name")
    .map(({ props }) => props.children);
const list = () => services.routines.list();
const drafts = () => services.routines.drafts();
const bring = async (...what: RoutineExercise[]) => {
  brings = what;
  await go("Add exercises");
  fireEvent.press(screen.getByText("Bring"));
  await settle();
};
const area = () => screen.UNSAFE_getByType(ScrollView);
const place = (what: Parameters<typeof fireEvent>[0], y: number, height: number) =>
  fireEvent(what, "layout", { nativeEvent: { layout: { x: 0, y, width: 380, height } } });
const watchScroll = () => jest.spyOn(ScrollView.prototype as any, "scrollTo").mockClear();
/** Android tells where each row is. A closed one is 74 high, and the open one 300. */
const placeRows = (openAt: number | null = null) => {
  let y = 0;
  const rows = within(screen.getByTestId("exercises")).getAllByTestId("name");
  rows.forEach((one, index) => {
    const height = index === openAt ? 300 : 74;
    place(one, y, height);
    y += height;
  });
};

/** The handle of a row, taken by a finger that goes `by` down. It lets go unless `hold`. */
const drag = (name: string, by: number, { hold = false, absoluteY = 400 } = {}) => {
  const finger = createGestureController(getByGestureTestId(`drag ${name}`) as PanGesture);
  act(() => {
    finger.begin({ absoluteY });
    finger.activate({ translationY: 0, absoluteY });
    finger.update({ translationY: by, absoluteY });
  });
  const letGo = () => act(() => finger.end({ translationY: by, absoluteY }));
  if (!hold) letGo();
  return letGo;
};

function app() {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <ToastProvider>
          <ServicesContext.Provider value={services}>
            <NavigationContainer>
              <SheetHost>
                <BehindSheet>
                  <Stack.Navigator screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="Tabs" component={Home} />
                    <Stack.Screen name="Builder" component={Builder} />
                    <Stack.Screen name="ChooseExercise" component={Choose} />
                    <Stack.Screen name="Exercise" component={Page} />
                  </Stack.Navigator>
                </BehindSheet>
              </SheetHost>
            </NavigationContainer>
          </ServicesContext.Provider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}
async function open(
  given: {
    params?: typeof params;
    routines?: Routine[];
    drafts?: Routine[];
    own?: OwnExercise[];
    body?: Partial<Body>;
  } = {},
) {
  params = given.params;
  services = mockServices({
    routines: mockRoutines(given),
    exercises: mockExercises({ own: given.own }),
    body: mockBody(given.body),
  });
  app();
  await enter();
}
const enter = async () => {
  fireEvent.press(screen.getByText("Home"));
  await settle();
};
const edit = (saved: Routine = PUSH) =>
  open({ params: { routineId: saved.id }, routines: [saved] });
/** One method that the test holds or breaks. */
const change = (method: Partial<RoutineServices>) => Object.assign(services.routines, method);
const isHome = () => screen.queryByLabelText("Routine name") === null;

beforeEach(() => {
  mockIds = 0;
  brings = [];
  jest.mocked(addLog).mockClear();
});
afterEach(() => jest.restoreAllMocks());

describe("a new routine", () => {
  test("is named, filled and saved, and goes back to where the person came from", async () => {
    await open();
    expect(screen.getByRole("header", { name: "New routine" })).toBeTruthy();
    expect(button("Save")).toBeDisabled();
    type("  Legs ");
    brings = [lift(PRESS), lift(CURL)];
    await go("Add exercises");
    fireEvent.press(screen.getByText("Bring"));
    await settle();
    expect(names()).toEqual([nameOf(PRESS), nameOf(CURL)]);
    await go("Save");
    expect(isHome()).toBe(true);
    expect(screen.getByText("Saved.")).toBeTruthy();
    expect(await list()).toEqual([
      { id: "new-1", name: "Legs", folder: null, sport: "lift", exercises: brings },
    ]);
    expect(await drafts()).toEqual([]);
  });

  test("what comes back is added once, also when the same comes again", async () => {
    await open();
    brings = [lift(PRESS)];
    for (let times = 0; times < 2; times++) {
      await go("Add exercises");
      fireEvent.press(screen.getByText("Bring"));
      await settle();
    }
    expect(names()).toEqual([nameOf(PRESS), nameOf(PRESS)]);
    type("Twice");
    await settle();
    expect(names()).toHaveLength(2);
  });

  test("without a name, Save puts the cursor in the field and says so", async () => {
    const focus = jest.spyOn(TextInput.prototype as any, "focus").mockImplementation(() => {});
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await open({ params: { start: routine([lift(PRESS)], { name: " " }) } });
    await go("Save");
    expect(focus).toHaveBeenCalled();
    expect(screen.getByText("Give it a name.")).toBeTruthy();
    expect(say).toHaveBeenCalledWith("Give it a name.");
    expect(await list()).toEqual([]);
    type("Push");
    expect(screen.queryByText("Give it a name.")).toBeNull();
  });

  test("a routine to start from is not saved yet, and asks before it goes", async () => {
    await open({ params: { start: PUSH } });
    expect(screen.getByRole("header", { name: "New routine" })).toBeTruthy();
    await go("Close");
    expect(screen.getByRole("header", { name: "Discard this routine?" })).toBeTruthy();
  });

  test("a routine to start from is kept at once, before anything is changed", async () => {
    await open({ params: { start: PUSH } });
    expect(await drafts()).toEqual([PUSH]);
    await go("Close");
    await go("Discard routine");
    expect(await drafts()).toEqual([]);
  });

  test("an empty one leaves nothing behind", async () => {
    await open();
    expect(await drafts()).toEqual([]);
    await go("Close");
    expect(await drafts()).toEqual([]);
  });

  test("ChooseExercise knows what is in it, also an own one", async () => {
    await open({ params: { start: routine([lift(PRESS), routineExercise(BOARD)]) } });
    await bring(lift(CURL));
    expect(chosen).toEqual({ returnTo: "Builder", has: [PRESS, "own-1"] });
  });

  test("the list scrolls to the first one that was added", async () => {
    const scroll = watchScroll();
    await open({ params: { start: PUSH } });
    place(screen.getByTestId("exercises"), 100, 222);
    placeRows();
    expect(scroll).not.toHaveBeenCalled();
    await bring(lift("plank"), lift(PRESS));
    placeRows();
    expect(scroll.mock.calls).toEqual([[{ y: 100 + 3 * 74 - 12 }]]);
  });

  test("the list ends above the keyboard", async () => {
    const under = () => StyleSheet.flatten(screen.getByTestId("keyboard").props.style).height;
    const keyboard = (height: number) =>
      act(() => {
        DeviceEventEmitter.emit(height ? "keyboardDidShow" : "keyboardDidHide", {
          endCoordinates: { height },
        });
      });
    await open();
    expect(under()).toBe(0);
    keyboard(312);
    expect(under()).toBe(312);
    keyboard(0);
    expect(under()).toBe(0);
  });

  test("an own exercise is added and saved", async () => {
    await open({ own: [BOARD] });
    type("Boards");
    brings = [routineExercise(BOARD)];
    await go("Add exercises");
    fireEvent.press(screen.getByText("Bring"));
    await settle();
    expect(names()).toEqual(["Board Press"]);
    await go("Save");
    expect((await list())[0]).toMatchObject({ exercises: [{ ownId: "own-1", catalogId: null }] });
  });
});

describe("an own exercise in a routine", () => {
  test("opens its page from its picture", async () => {
    await open({ params: { start: routine([routineExercise(BOARD)]) }, own: [BOARD] });
    await go(`Open ${BOARD.name}`);
    expect(screen.getByText("Page of own-1")).toBeTruthy();
  });
});

describe("the exercises", () => {
  test("Undo puts a removed exercise back in its place", async () => {
    await edit();
    await go(row(RAISE));
    await go("Remove");
    expect(names()).toEqual([nameOf(PRESS), nameOf(CURL)]);
    await go("Undo");
    expect(names()).toEqual([nameOf(PRESS), nameOf(RAISE), nameOf(CURL)]);
    expect(await drafts()).toEqual([PUSH]);
  });

  test("Undo keeps what changed after the removal", async () => {
    await edit();
    await go(row(RAISE));
    await go("Remove");
    type("Push day");
    await go(row(CURL));
    await go("More sets");
    await go("Undo");
    expect(nameField().props.value).toBe("Push day");
    expect(names()).toEqual([nameOf(PRESS), nameOf(RAISE), nameOf(CURL)]);
    expect(await drafts()).toMatchObject([{ exercises: [{ sets: 3 }, { sets: 3 }, { sets: 4 }] }]);
  });

  test("Undo after another edit makes the superset again, for either one of the pair", async () => {
    for (const id of [PRESS, RAISE]) {
      await edit(routine(toggleSuperset(PUSH.exercises, 0)));
      await go(row(id));
      await go("Remove");
      expect(screen.queryByText("Superset A")).toBeNull();
      type("Push day");
      await go(row(CURL));
      await go("More sets");
      await go("Undo");
      expect(names()).toEqual(PUSH.exercises.map(({ name }) => name));
      expect(screen.getAllByText("Superset A")).toHaveLength(2);
      const [draft] = (await drafts()) as Lifting[];
      const [first, second, third] = draft!.exercises;
      expect(first!.supersetGroup).not.toBeNull();
      expect(second!.supersetGroup).toBe(first!.supersetGroup);
      expect(third).toMatchObject({ supersetGroup: null, sets: 4 });
      screen.unmount();
    }
  });

  test("Undo after the partner moved puts it next to its partner", async () => {
    await edit(routine(toggleSuperset(PUSH.exercises, 0)));
    await go(row(RAISE));
    await go("Remove");
    await go(row(PRESS));
    await go("Move down");
    await go("Undo");
    expect(names()).toEqual([nameOf(CURL), nameOf(PRESS), nameOf(RAISE)]);
    expect(screen.getAllByText("Superset A")).toHaveLength(2);
  });

  test("Undo doesn't take a new superset apart", async () => {
    await edit();
    await go(row(RAISE));
    await go("Remove");
    await go(row(PRESS));
    await go("Superset with next");
    await go("Undo");
    expect(names()).toEqual([nameOf(PRESS), nameOf(CURL), nameOf(RAISE)]);
    expect(screen.getAllByText("Superset A")).toHaveLength(2);
  });

  test("Undo after leaving brings no draft back", async () => {
    await edit();
    await go(row(RAISE));
    await go("Remove");
    await go("Close");
    await go("Discard changes");
    expect(isHome()).toBe(true);
    if (screen.queryByText("Undo")) await go("Undo");
    expect(await drafts()).toEqual([]);
  });

  test("Move up and Move down move it, say the place and stay open", async () => {
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await edit();
    await go(row(PRESS));
    expect(button("Move up")).toBeDisabled();
    await go("Move down");
    expect(names()).toEqual([nameOf(RAISE), nameOf(PRESS), nameOf(CURL)]);
    expect(say).toHaveBeenLastCalledWith(`${nameOf(PRESS)}, 2 of 3`);
    await go("Move down");
    expect(button("Move down")).toBeDisabled();
    await go("Move up");
    expect(names()).toEqual([nameOf(RAISE), nameOf(PRESS), nameOf(CURL)]);
    expect(screen.getByRole("button", { expanded: true, name: row(PRESS) })).toBeTruthy();
  });

  test("two entries of the same exercise swap places", async () => {
    await edit(routine([lift(PRESS), { ...lift(PRESS), sets: 5 }]));
    await go(/, 3 sets of/);
    expect(button("Move up")).toBeDisabled();
    await go("Move down");
    expect((await drafts()) as Lifting[]).toMatchObject([
      { exercises: [{ sets: 5 }, { sets: 3 }] },
    ]);
    expect(button("Move down")).toBeDisabled();
    expect(screen.getByRole("button", { expanded: true, name: /, 3 sets of/ })).toBeTruthy();
  });

  test("an imported group that is no pair doesn't make Move work at the end", async () => {
    const alone = { ...lift(CURL), supersetGroup: 7 };
    await edit(routine([lift(PRESS), alone]));
    await go(row(CURL));
    expect(button("Move down")).toBeDisabled();
    await go("Move up");
    expect(names()).toEqual([nameOf(CURL), nameOf(PRESS)]);
    expect(screen.getByRole("button", { expanded: true, name: row(CURL) })).toBeTruthy();
  });

  test("the list scrolls along with a row that moves, so its button stays under the finger", async () => {
    await edit();
    await go(row(PRESS));
    placeRows(0);
    fireEvent.scroll(area(), { nativeEvent: { contentOffset: { x: 0, y: 200 } } });
    const scroll = watchScroll();
    await go("Move down");
    placeRows(1);
    // Before Android has told where the list is now
    await go("Move down");
    placeRows(2);
    await go("Move up");
    placeRows(1);
    await go("More sets");
    expect(scroll.mock.calls).toEqual([274, 348, 274].map((y) => [{ y, animated: false }]));
  });

  test("at the top the list makes room instead, until the row closes", async () => {
    const top = () => StyleSheet.flatten(area().props.contentContainerStyle).paddingTop;
    await edit();
    await go(row(CURL));
    placeRows(2);
    fireEvent.scroll(area(), { nativeEvent: { contentOffset: { x: 0, y: 50 } } });
    const scroll = watchScroll();
    await go("Move up");
    placeRows(1);
    expect(top()).toBe(24);
    await go("Move up");
    placeRows(0);
    expect(top()).toBe(98);
    await go("Move down");
    expect(top()).toBe(24);
    expect(scroll.mock.calls).toEqual([0, 0, 0].map((y) => [{ y, animated: false }]));
    await go(row(CURL));
    expect(top()).toBe(0);
  });

  test("the list scrolls by a whole superset when a row passes one", async () => {
    await edit(routine(toggleSuperset(PUSH.exercises, 1)));
    await go(row(PRESS));
    placeRows(0);
    const scroll = watchScroll();
    await go("Move down");
    expect(names()).toEqual([nameOf(RAISE), nameOf(CURL), nameOf(PRESS)]);
    expect(scroll.mock.calls).toEqual([[{ y: 148, animated: false }]]);
  });

  test("the steppers change sets, rest and reps, and the fewest never passes the most", async () => {
    await edit(routine([{ ...lift(CURL), repsMin: 8, repsMax: 9, restSeconds: 75 }]));
    await go(row(CURL));
    await go("More sets");
    await go("More rest");
    await go("More fewest reps");
    expect(screen.getByText("4 × 9, rest 1:30")).toBeTruthy();
    // The most stops at the fewest
    await go("Less most reps");
    expect(screen.getByText("4 × 9, rest 1:30")).toBeTruthy();
    for (let times = 0; times < 3; times++) await go("Less sets");
    expect(button("Less sets")).toBeDisabled();
  });

  describe("a typed number", () => {
    const curls = (more: Partial<RoutineExercise>) => [
      { ...lift(CURL), restSeconds: 120, ...more },
    ];
    /** The field stays open, as when nothing on the phone has closed it. */
    const typeIn = (label: string, text: string) => {
      fireEvent.press(screen.getByRole("adjustable", { name: new RegExp(`^${label}, `) }));
      fireEvent.changeText(screen.getByLabelText(label), text);
    };
    const editCurl = async (more: Partial<RoutineExercise> = {}) => {
      await edit(routine([...curls(more), lift(PRESS), lift(RAISE)]));
      await go(row(CURL));
    };
    const sets = async () =>
      ((await drafts())[0] as Lifting | undefined)?.exercises.map((each) => each.sets);

    test("is saved when Save is tapped at once", async () => {
      await editCurl();
      typeIn("Sets", "5");
      await go("Save");
      expect(isHome()).toBe(true);
      expect(((await list())[0] as Lifting).exercises[0]!.sets).toBe(5);
    });

    test("is a change that Close asks about", async () => {
      await editCurl();
      typeIn("Sets", "5");
      await go("Close");
      expect(screen.getByText("Discard changes?")).toBeTruthy();
      await go("Keep editing");
      expect(screen.getByText("5 × 8–12, rest 2:00")).toBeTruthy();
      await go("Close");
      await go("Discard changes");
      expect(isHome()).toBe(true);
      expect(((await list())[0] as Lifting).exercises[0]!.sets).toBe(3);
    });

    test("that takes the change back lets Close go at once", async () => {
      await editCurl();
      await go("More sets");
      typeIn("Sets", "3");
      await go("Close");
      expect(isHome()).toBe(true);
      expect(await drafts()).toEqual([]);
    });

    test.each<[string, string | RegExp, number[]]>([
      ["moving it", "Move down", [3, 5, 3]],
      ["a superset", "Superset with next", [5, 3, 3]],
      ["another number", "More rest", [5, 3, 3]],
      ["another row", row(PRESS), [5, 3, 3]],
      ["its own row", row(CURL), [5, 3, 3]],
      ["the picture", `How to do ${nameOf(CURL)}`, [5, 3, 3]],
      ["adding", "Add exercises", [5, 3, 3]],
      ["a folder", "Gym", [5, 3, 3]],
      ["a new folder", "New folder", [5, 3, 3]],
      ["deleting", "Delete routine", [5, 3, 3]],
    ])("is taken by %s", async (_what, name, expected) => {
      await editCurl();
      typeIn("Sets", "5");
      await go(name);
      expect(await sets()).toEqual(expected);
      expect(screen.queryByLabelText("Sets")).toBeNull();
    });

    test("is taken before a suggested one is added", async () => {
      await editCurl();
      typeIn("Sets", "5");
      const add = within(screen.getByTestId("suggested")).getAllByRole("button", { name: /^Add / });
      fireEvent.press(add[0]!);
      await settle();
      expect((await sets())!.slice(0, 3)).toEqual([5, 3, 3]);
      expect(names()).toHaveLength(4);
    });

    test("comes back with Undo after Remove", async () => {
      await editCurl();
      typeIn("Sets", "5");
      await go("Remove");
      expect(await sets()).toEqual([3, 3]);
      await go("Undo");
      expect(await sets()).toEqual([5, 3, 3]);
    });

    test("is taken by Undo of an earlier removal", async () => {
      await editCurl();
      await go(row(RAISE));
      await go("Remove");
      await go(row(CURL));
      typeIn("Sets", "5");
      await go("Undo");
      expect(await sets()).toEqual([5, 3, 3]);
    });

    test("is taken by Undo of an added one", async () => {
      await editCurl();
      const add = within(screen.getByTestId("suggested")).getAllByRole("button", { name: /^Add / });
      fireEvent.press(add[0]!);
      await settle();
      typeIn("Sets", "5");
      await go("Undo");
      expect(await sets()).toEqual([5, 3, 3]);
    });

    test("counts for the step on another number", async () => {
      await editCurl({ repsMin: 8, repsMax: 12 });
      typeIn("Fewest reps", "15");
      await go("More most reps");
      // The fewest stopped at the most
      expect(screen.getByText("3 × 12–13, rest 2:00")).toBeTruthy();
    });

    test("is taken when another one is opened", async () => {
      await editCurl();
      typeIn("Sets", "5");
      typeIn("Rest", "90");
      await go("Save");
      expect(((await list())[0] as Lifting).exercises[0]).toMatchObject({
        sets: 5,
        restSeconds: 90,
      });
    });

    test("stays in the range, and the fewest never passes the most", async () => {
      await editCurl();
      typeIn("Sets", "99");
      typeIn("Most reps", "6");
      await go("Save");
      expect(((await list())[0] as Lifting).exercises[0]).toMatchObject({
        sets: 20,
        repsMin: 8,
        repsMax: 8,
      });
    });

    test("of the rest is in seconds, seen as a time and said in words", async () => {
      await editCurl();
      expect(screen.getByRole("adjustable", { name: "Rest, 2 minutes" })).toBeTruthy();
      typeIn("Rest", "90");
      await go(row(PRESS));
      await go(row(CURL));
      const rest = screen.getByRole("adjustable", { name: "Rest, 1 minute 30 seconds" });
      expect(within(rest).getByText("1:30")).toBeTruthy();
    });
  });

  test("the body shows the muscles, strong from 3 sets on", async () => {
    await edit(routine([lift(PRESS)]));
    const body = within(screen.getByTestId("body", { includeHiddenElements: true }));
    const fill = (name: string) =>
      body.getByTestId(name, { includeHiddenElements: true }).props.fill.payload;
    const none = fill("back calves");
    const main = fill("front chest");
    const helping = fill("back triceps");
    expect(new Set([none, main, helping]).size).toBe(3);
    await go(row(PRESS));
    await go("Less sets");
    expect(fill("front chest")).toBe(helping);
  });

  test("a step draws the body again only when a color changes, and no picture", async () => {
    await edit(routine([{ ...lift(PRESS), sets: 8 }, lift(RAISE), lift(CURL)]));
    await go(row(PRESS));
    mockMuscle.mockClear();
    mockImage.mockClear();
    fireEvent.press(screen.getByLabelText("More sets"));
    fireEvent.press(screen.getByLabelText("More sets"));
    expect(screen.getByText(/^10 × /)).toBeTruthy();
    expect(mockMuscle).not.toHaveBeenCalled();
    expect(mockImage).not.toHaveBeenCalled();
  });

  test.each([
    [1, "row"],
    [2, "column"],
  ])(
    "with text %s times as large the body and the muscles stand in a %s",
    async (fontScale, way) => {
      const window = { width: 320, height: 640, scale: 2, fontScale };
      const before = Dimensions.get("window");
      act(() => Dimensions.set({ window }));
      try {
        await edit();
        expect(StyleSheet.flatten(screen.getByTestId("volume").props.style).flexDirection).toBe(
          way,
        );
      } finally {
        act(() => Dimensions.set({ window: before }));
      }
    },
  );

  test("a plank shows seconds and no weight", async () => {
    await open({ params: { start: routine([lift("plank")]) } });
    const plank = button("Plank, 3 sets of 30 to 60 seconds, rest 1 minute");
    expect(within(plank).getByText("3 × 30–60 s, rest 1:00")).toBeTruthy();
    await go(/^Plank, /);
    expect(screen.getByText("Fewest seconds")).toBeTruthy();
    await go("More fewest seconds");
    expect(screen.getByText("3 × 35–60 s, rest 1:00")).toBeTruthy();
    // All that can be changed, so there is no weight among it
    const steppers = within(screen.getByTestId("exercises")).getAllByRole("button", {
      name: /^More /,
    });
    expect(steppers.map(({ props }) => props.accessibilityLabel)).toEqual([
      "More sets",
      "More rest",
      "More fewest seconds",
      "More most seconds",
    ]);
  });

  test("a superset is made with the next one and taken apart", async () => {
    await edit();
    await go(row(PRESS));
    await go("Superset with next");
    expect(screen.getAllByText("Superset A")).toHaveLength(2);
    await go("Remove superset");
    expect(screen.queryByText("Superset A")).toBeNull();
    await go(row(CURL));
    expect(button("Superset with next")).toBeDisabled();
  });

  test("the second superset has its own letter", async () => {
    const four = [PRESS, RAISE, CURL, "plank"].map(lift);
    await edit(routine(toggleSuperset(toggleSuperset(four, 0), 2)));
    expect(screen.getAllByText(/^Superset/).map(({ props }) => props.children)).toEqual([
      "Superset A",
      "Superset A",
      "Superset B",
      "Superset B",
    ]);
  });

  test("a lift of a program keeps its sets and reps", async () => {
    const program = { kind: "t1" } as const;
    await edit(routine([{ ...lift(PRESS), program }]));
    await go(row(PRESS));
    expect(screen.queryByText("Sets")).toBeNull();
    expect(screen.queryByText(/reps/)).toBeNull();
    expect(screen.getByText("Rest")).toBeTruthy();
  });

  test("the picture opens the exercise, and Back finds the routine as it was", async () => {
    await edit();
    type("Push day");
    await go(`How to do ${nameOf(PRESS)}`);
    expect(screen.getByText(`Page of ${PRESS}`)).toBeTruthy();
    fireEvent.press(screen.getByText(`Page of ${PRESS}`));
    await settle();
    expect(screen.queryByText(`Page of ${PRESS}`)).toBeNull();
    expect(nameField().props.value).toBe("Push day");
    expect(names()).toEqual(PUSH.exercises.map(({ name }) => name));
    await go("Save");
    expect(await list()).toEqual([{ ...PUSH, name: "Push day" }]);
  });

  test.each([
    [{ sets: 1, restSeconds: 60 }, "1 set of 8 to 12 reps, rest 1 minute"],
    [{ sets: 3, restSeconds: 120 }, "3 sets of 8 to 12 reps, rest 2 minutes"],
    [{ sets: 3, restSeconds: 75 }, "3 sets of 8 to 12 reps, rest 1 minute 15 seconds"],
    [{ sets: 3, restSeconds: 45 }, "3 sets of 8 to 12 reps, rest 45 seconds"],
    [{ sets: 3, restSeconds: 0 }, "3 sets of 8 to 12 reps, no rest"],
    [{ repsMin: 1, repsMax: 1, restSeconds: 60 }, "3 sets of 1 rep, rest 1 minute"],
  ])("%j is said in words", async (more, said) => {
    await edit(routine([{ ...lift(CURL), ...more }]));
    expect(button(`${nameOf(CURL)}, ${said}`)).toBeTruthy();
  });

  test("one set of a muscle is said as one", async () => {
    await edit(routine([{ ...lift(PRESS), sets: 1 }]));
    expect(screen.getByLabelText("Chest, 1 set")).toBeTruthy();
  });

  test("shows the sets for each muscle and the time", async () => {
    await edit();
    expect(screen.getByLabelText("Chest, 3 sets")).toBeTruthy();
    expect(screen.getByText(/^about \d+ min$/)).toBeTruthy();
  });

  test("the time stands on its own, away from the muscles", async () => {
    await edit();
    const time = /^about \d+ min$/;
    expect(screen.getByText(time)).toBeTruthy();
    expect(within(screen.getByTestId("volume")).queryByText(time)).toBeNull();
  });

  test("says how many muscles are not in the list", async () => {
    const before = Dimensions.get("window");
    act(() => Dimensions.set({ window: { width: 412, height: 915, scale: 2, fontScale: 1 } }));
    try {
      await edit(routine([PRESS, "lat-pulldown", CURL].map(lift)));
      const listed = within(screen.getByTestId("volume")).getAllByLabelText(/, [\d.]+ sets?$/);
      expect(listed).toHaveLength(5);
      // Chest, front delts, triceps, lats, biceps, forearms and upper back
      expect(screen.getByText("and 2 more")).toBeTruthy();
    } finally {
      act(() => Dimensions.set({ window: before }));
    }
  });

  test("suggests for the muscles of the name and of the routine, and no legs", async () => {
    const ids = [PRESS, "lat-pulldown", "cable-seated-row", "dumbbell-curl"];
    await edit(routine(ids.map(lift), { name: "Chest, lats and biceps" }));
    const add = within(screen.getByTestId("suggested")).getAllByRole("button", { name: /^Add / });
    expect(add).toHaveLength(2);
    for (const each of add) {
      const name = each.props.accessibilityLabel.replace("Add ", "");
      const { primary } = CATALOG.find((exercise) => exercise.name === name)!;
      expect(["chest", "lats", "biceps", "upper-back"]).toEqual(expect.arrayContaining(primary));
    }
  });

  test("Swap puts a similar one in its place with the same sets, and Undo goes back", async () => {
    const old = { ...lift(PRESS), sets: 5, repsMin: 4, repsMax: 6, restSeconds: 180 };
    const saved = routine([old, lift(CURL)]);
    await edit(saved);
    await go(row(PRESS));
    await go("Swap");
    const first = similar(PRESS, NO_BODY)[0]!;
    await go(new RegExp(`^${first.name}, `));
    expect(names()).toEqual([first.name, nameOf(CURL)]);
    expect(screen.getByText("5 × 4–6, rest 3:00")).toBeTruthy();
    await go("Undo");
    expect(names()).toEqual([nameOf(PRESS), nameOf(CURL)]);
    expect(await drafts()).toEqual([saved]);
  });

  test("Swap finds any exercise by its name", async () => {
    await edit();
    await go(row(PRESS));
    await go("Swap");
    fireEvent.changeText(screen.getByLabelText("Search exercises"), "plank");
    await settle();
    await go(/^Plank, /);
    expect(names()[0]).toBe("Plank");
    // Seconds, so the reps of the press don't go along
    expect(screen.getByText("3 × 30–60 s, rest 2:00")).toBeTruthy();
  });

  test("Swap leaves the program with the old lift, and Undo brings it back", async () => {
    const program = { kind: "t2" } as const;
    const saved = routine([{ ...lift(PRESS), repsMin: 10, repsMax: 10, program }]);
    await edit(saved);
    await go(row(PRESS));
    await go("Swap");
    await go(new RegExp(`^${similar(PRESS, NO_BODY)[0]!.name}, `));
    expect(screen.getByText("3 × 10, rest 2:00")).toBeTruthy();
    await go("Undo");
    expect(screen.getByText("3 sets, rest 2:00")).toBeTruthy();
    expect(await drafts()).toEqual([saved]);
  });

  test("Swap offers nothing that is in the routine already", async () => {
    const first = similar(PRESS, NO_BODY)[0]!;
    await edit(routine([lift(PRESS), lift(first.id)]));
    await go(row(PRESS));
    await go("Swap");
    const offered = () => screen.queryByRole("button", { name: new RegExp(`^${first.name}, `) });
    expect(offered()).toBeNull();
    fireEvent.changeText(screen.getByLabelText("Search exercises"), first.name);
    await settle();
    expect(offered()).toBeNull();
  });

  test("suggests no press over the head for an injured shoulder", async () => {
    const saved = routine(
      [
        "barbell-back-squat",
        PRESS,
        "lat-pulldown",
        "cable-seated-row",
        "barbell-romanian-deadlift",
      ].map(lift),
    );
    const suggested = () =>
      within(screen.getByTestId("suggested")).queryByRole("button", {
        name: `Add ${nameOf("dumbbell-shoulder-press")}`,
      });
    await edit(saved);
    expect(suggested()).toBeTruthy();
    screen.unmount();
    const params = { routineId: saved.id };
    await open({ params, routines: [saved], body: INJURED });
    expect(suggested()).toBeNull();
  });

  test("a suggested exercise is added at the end, and Undo takes it away", async () => {
    await edit();
    const add = within(screen.getByTestId("suggested")).getAllByRole("button", { name: /^Add / });
    expect(add.length).toBeLessThanOrEqual(2);
    const added = add[0]!.props.accessibilityLabel.replace("Add ", "");
    fireEvent.press(add[0]!);
    await settle();
    expect(names()).toEqual([...PUSH.exercises.map(({ name }) => name), added]);
    await go("Undo");
    expect(names()).toHaveLength(3);
  });

  test("Undo takes a suggested one away also after its sets were changed", async () => {
    await edit();
    fireEvent.press(
      within(screen.getByTestId("suggested")).getAllByRole("button", { name: /^Add / })[0]!,
    );
    await settle();
    await go(new RegExp(`^${names().at(-1)}, `));
    await go("More sets");
    await go("Undo");
    expect(names()).toEqual(PUSH.exercises.map(({ name }) => name));
  });
});

describe("the folder", () => {
  test("a new one has the cursor in its field", async () => {
    await edit();
    await go("New folder");
    expect(screen.getByLabelText("Folder name").props.autoFocus).toBe(true);
  });

  test("one that is typed is saved with the routine", async () => {
    await edit();
    await go("New folder");
    fireEvent.changeText(screen.getByLabelText("Folder name"), "Winter ");
    await go("Done");
    expect(screen.getByRole("button", { name: "Winter", selected: true })).toBeTruthy();
    await go("Save");
    expect(await list()).toEqual([{ ...PUSH, folder: "Winter" }]);
  });

  test("closing the sheet keeps what was typed", async () => {
    await edit();
    await go("New folder");
    fireEvent.changeText(screen.getByLabelText("Folder name"), "Winter");
    await go("Close");
    expect(screen.getByRole("button", { name: "Winter", selected: true })).toBeTruthy();
  });

  test("an empty name changes nothing, and a second tap takes a folder away", async () => {
    await edit(routine([lift(PRESS)], { folder: "Gym" }));
    await go("New folder");
    fireEvent.changeText(screen.getByLabelText("Folder name"), " ");
    await go("Done");
    expect(screen.getByRole("button", { name: "Gym", selected: true })).toBeTruthy();
    await go("Gym");
    await go("Save");
    expect((await list())[0]!.folder).toBeNull();
  });
});

describe("leaving", () => {
  test("nothing changed: it goes at once and touches no draft of another routine", async () => {
    const other = routine([lift(CURL)], { id: "other", name: "Other" });
    await open({ params: { routineId: "push" }, routines: [PUSH], drafts: [other] });
    await go("Close");
    expect(isHome()).toBe(true);
    expect(await drafts()).toEqual([other]);
  });

  test("with changes it asks first, and Keep editing loses nothing", async () => {
    await edit();
    type("Push day");
    await go("Close");
    expect(screen.getByRole("header", { name: "Discard changes?" })).toBeTruthy();
    await go("Keep editing");
    expect(nameField().props.value).toBe("Push day");
    await go("Close");
    await go("Discard changes");
    expect(isHome()).toBe(true);
    expect(await list()).toEqual([PUSH]);
    expect(await drafts()).toEqual([]);
  });

  test("a change that was taken back leaves no draft, and a late Undo makes none", async () => {
    await open();
    brings = [lift(PRESS)];
    await go("Add exercises");
    fireEvent.press(screen.getByText("Bring"));
    await settle();
    await go(row(PRESS));
    await go("Remove");
    await go("Close");
    expect(isHome()).toBe(true);
    expect(await drafts()).toEqual([]);
    await go("Undo");
    expect(await drafts()).toEqual([]);
  });

  test("two taps on Discard go back one screen", async () => {
    await edit();
    type("Push day");
    await go("Close");
    const discard = button("Discard changes");
    fireEvent.press(discard);
    fireEvent.press(discard);
    await settle();
    expect(await screen.findByText("Home")).toBeTruthy();
    expect(addLog).not.toHaveBeenCalled();
  });
});

describe("saving", () => {
  test("two taps make one routine", async () => {
    await open({ params: { start: PUSH } });
    const save = jest.spyOn(services.routines, "save");
    const tap = button("Save");
    fireEvent.press(tap);
    fireEvent.press(tap);
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(isHome()).toBe(true);
    expect(await list()).toHaveLength(1);
  });

  test("one that fails keeps everything and can be tried again", async () => {
    await edit();
    type("Push day");
    const { save } = services.routines;
    change({ save: async () => Promise.reject(new Error("full")) });
    await go("Save");
    expect(screen.getByText("The routine couldn’t be saved. Try again.")).toBeTruthy();
    expect(nameField().props.value).toBe("Push day");
    change({ save });
    await go("Save");
    expect((await list())[0]!.name).toBe("Push day");
  });
});

describe("deleting", () => {
  test("asks, deletes once, and Undo brings it back", async () => {
    await edit();
    const remove = jest.spyOn(services.routines, "remove");
    await go("Delete routine");
    expect(screen.getByRole("header", { name: "Delete this routine?" })).toBeTruthy();
    // Delete routine was at the bottom, so the safe one is there now
    expect(screen.getAllByRole("button").at(-1)).toBe(button("Keep it"));
    const tap = button("Delete");
    fireEvent.press(tap);
    fireEvent.press(tap);
    await settle();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(isHome()).toBe(true);
    expect(await list()).toEqual([]);
    await go("Undo");
    expect(await list()).toEqual([PUSH]);
  });

  test("Undo brings the unsaved changes back too", async () => {
    await edit();
    type("Push day");
    await go("Delete routine");
    await go("Delete");
    expect(await drafts()).toEqual([]);
    await go("Undo");
    expect(await list()).toEqual([PUSH]);
    expect(await drafts()).toEqual([{ ...PUSH, name: "Push day" }]);
    await enter();
    expect(nameField().props.value).toBe("Push day");
  });

  test("a new routine has nothing to delete", async () => {
    await open({ params: { start: PUSH } });
    expect(screen.queryByRole("button", { name: "Delete routine" })).toBeNull();
  });
});

describe("the draft", () => {
  test("of each routine comes back after a restart, and saving one keeps the other", async () => {
    const folder = mkdtempSync(join(tmpdir(), "builder-"));
    let stop = () => {};
    /** The app from its start, on the same file. */
    const start = async (given: typeof params) => {
      stop();
      const db = await createFileTestDb(join(folder, "store.db"));
      const store = await openStore(db);
      services = mockServices({ routines: liveRoutines(store), exercises: liveExercises(store) });
      params = given;
      const drawn = app();
      stop = () => {
        drawn.unmount();
        db.close();
      };
      await enter();
    };
    await start(undefined);
    type("Half done");
    await bring(lift(PRESS));
    await start({ start: PUSH });
    await start(undefined);
    // Each new routine starts empty
    expect(nameField().props.value).toBe("");
    expect((await drafts()).map(({ name }) => name)).toEqual(["Push", "Half done"]);

    await start({ routineId: "push" });
    expect(screen.getByRole("header", { name: "New routine" })).toBeTruthy();
    expect(names()).toHaveLength(3);
    await go("Save");
    expect((await drafts()).map(({ name }) => name)).toEqual(["Half done"]);

    await start({ routineId: "push" });
    type("Push day");
    await settle();
    await start({ routineId: "new-1" });
    expect(nameField().props.value).toBe("Half done");
    expect(names()).toEqual([nameOf(PRESS)]);

    await start({ routineId: "push" });
    expect(nameField().props.value).toBe("Push day");
    expect(screen.getByRole("header", { name: "Edit routine" })).toBeTruthy();
    await go("Close");
    await go("Discard changes");
    expect((await drafts()).map(({ name }) => name)).toEqual(["Half done"]);
    expect(await list()).toEqual([PUSH]);
    stop();
    rmSync(folder, { recursive: true });
  });

  test("of a saved routine is not a new one", async () => {
    await open({ routines: [PUSH], drafts: [{ ...PUSH, name: "Changed" }] });
    expect(nameField().props.value).toBe("");
  });

  test("a store that can't be read shows no empty routine", async () => {
    params = { routineId: "push" };
    services = mockServices({ routines: mockRoutines({ routines: [PUSH] }) });
    const { list: read } = services.routines;
    change({ list: async () => Promise.reject(new Error("locked")) });
    app();
    await enter();
    expect(isHome()).toBe(true);
    expect(screen.getByText("The routine couldn’t be opened.")).toBeTruthy();
    change({ list: read });
    await go("Try again");
    expect(nameField().props.value).toBe("Push");
  });
});

test("every button is at least 44 high", async () => {
  await edit();
  await go(row(PRESS));
  for (const one of screen.getAllByRole("button")) {
    const style = StyleSheet.flatten(one.props.style) as { minHeight?: number; height?: number };
    expect(style.minHeight ?? style.height).toBeGreaterThanOrEqual(44);
  }
});

describe("dragging by the handle", () => {
  const open3 = async (saved = PUSH) => {
    await open({ params: { routineId: saved.id }, routines: [saved] });
    placeRows();
  };

  test("a row goes where it is let go, and is saved there", async () => {
    await open3();
    drag(nameOf(PRESS), 200);
    expect(names()).toEqual([nameOf(RAISE), nameOf(CURL), nameOf(PRESS)]);
    await go("Save");
    expect((await list())[0]).toMatchObject({
      exercises: [{ catalogId: RAISE }, { catalogId: CURL }, { catalogId: PRESS }],
    });
  });

  test("an open row closes when it is dragged itself", async () => {
    await open3();
    await go(row(PRESS));
    const letGo = drag(nameOf(PRESS), 200, { hold: true });
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
    letGo();
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
  });

  test("another open row stays open, also in its new place", async () => {
    await open3();
    await go(row(PRESS));
    placeRows(0);
    drag(nameOf(CURL), -500);
    expect(names()).toEqual([nameOf(CURL), nameOf(PRESS), nameOf(RAISE)]);
    expect(button(row(PRESS)).props.accessibilityState).toMatchObject({ expanded: true });
  });

  test("the way before the handle was taken counts too", async () => {
    await open3();
    const finger = createGestureController(
      getByGestureTestId(`drag ${nameOf(PRESS)}`) as PanGesture,
    );
    act(() => {
      finger.begin({ absoluteY: 400 });
      finger.activate({ translationY: 0, absoluteY: 480 });
      finger.end({ translationY: 0, absoluteY: 480 });
    });
    expect(names()).toEqual([nameOf(RAISE), nameOf(PRESS), nameOf(CURL)]);
  });

  test("no row jumps at the drop: its way is taken off where it is laid out", async () => {
    await open3();
    drag(nameOf(PRESS), 200);
    const tops = screen.getAllByTestId("row").map((one) => StyleSheet.flatten(one.props.style).top);
    expect(tops).toEqual([74, 74, -148]);
  });

  test("a superset moves as one", async () => {
    await open3(routine(toggleSuperset([lift(PRESS), lift(RAISE), lift(CURL)], 0)));
    drag(nameOf(RAISE), 100);
    expect(names()).toEqual([nameOf(CURL), nameOf(PRESS), nameOf(RAISE)]);
  });

  test("the actions of the handle move it too", async () => {
    await open3();
    fireEvent(screen.getByLabelText(`Move ${nameOf(PRESS)}`), "accessibilityAction", {
      nativeEvent: { actionName: "down" },
    });
    expect(names()).toEqual([nameOf(RAISE), nameOf(PRESS), nameOf(CURL)]);
  });

  test("Undo after a drag puts a removed exercise back where it was", async () => {
    await open3();
    await go(row(RAISE));
    await go("Remove");
    placeRows();
    drag(nameOf(CURL), -74);
    expect(names()).toEqual([nameOf(CURL), nameOf(PRESS)]);
    await go("Undo");
    expect(names()).toEqual([nameOf(CURL), nameOf(RAISE), nameOf(PRESS)]);
  });

  test("Undo with a second finger ends the drag, and the next one works", async () => {
    await open3();
    await go(row(PRESS));
    await go("Remove");
    placeRows();
    const letGo = drag(nameOf(CURL), -74, { hold: true });
    await go("Undo");
    letGo();
    expect(names()).toEqual([nameOf(PRESS), nameOf(RAISE), nameOf(CURL)]);
    placeRows();
    drag(nameOf(PRESS), 200);
    expect(names()).toEqual([nameOf(RAISE), nameOf(CURL), nameOf(PRESS)]);
  });

  test("the actions of the handle leave a closed row closed", async () => {
    await open3();
    fireEvent(screen.getByLabelText(`Move ${nameOf(PRESS)}`), "accessibilityAction", {
      nativeEvent: { actionName: "down" },
    });
    expect(names()).toEqual([nameOf(RAISE), nameOf(PRESS), nameOf(CURL)]);
    expect(screen.queryByRole("button", { name: "Move down" })).toBeNull();
  });

  test("near the edge the list scrolls", async () => {
    await open3();
    const scrolled = watchScroll();
    const letGo = drag(nameOf(PRESS), 20, { hold: true, absoluteY: 5000 });
    await settle();
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ y: 8 }));
    letGo();
    scrolled.mockClear();
    await settle();
    expect(scrolled).not.toHaveBeenCalled();
  });

  test("a finger that rests at the edge moves nothing", async () => {
    await open3();
    const scrolled = watchScroll();
    const letGo = drag(nameOf(PRESS), 0, { hold: true, absoluteY: 5000 });
    await settle();
    expect(scrolled).not.toHaveBeenCalled();
    letGo();
  });

  test("with the animations of the phone off, a row moves without them", async () => {
    jest.spyOn(require("react-native-reanimated"), "useReducedMotion").mockReturnValue(true);
    await open3();
    expect(screen.UNSAFE_queryAllByProps({ testID: "row" })[0]!.props.layout).toBeUndefined();
    drag(nameOf(PRESS), 200);
    expect(names()).toEqual([nameOf(RAISE), nameOf(CURL), nameOf(PRESS)]);
  });
});
