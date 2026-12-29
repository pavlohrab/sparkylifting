import { createNavigationContainerRef, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Image } from "expo-image";
import {
  AppState,
  type AppStateStatus,
  Dimensions,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import * as Reanimated from "react-native-reanimated";
import { equipmentOf, JOINT_PLAIN } from "../src/catalog/labels";
import { animation, still } from "../src/catalog/media";
import { byId, CATALOG } from "../src/catalog/types";
import { biomech } from "../src/core/biomech";
import { gearOf } from "../src/core/gear";
import * as Similar from "../src/core/similar";
import { familyOf } from "../src/core/variations";
import type { LiftingStackParamList } from "../src/navigation";
import type { Body } from "../src/core/body";
import { Exercise } from "../src/screens/Exercise";
import type { BodyServices } from "../src/services/bodyTypes";
import { mockBody } from "../src/services/mockBody";
import { mockServices } from "../src/services/mockServices";
import { ServicesContext } from "../src/services/types";
import { ToastProvider } from "../src/ui/Toast";

const Stack = createNativeStackNavigator<LiftingStackParamList>();
const NOT_CHECKED = "Our estimate, not checked.";
const window = Dimensions.get("window");
const animate = jest.spyOn(Image.prototype, "startAnimating");
const stop = jest.spyOn(Image.prototype, "stopAnimating");

let bodyNow: BodyServices;
async function open(id: string, body?: Partial<Body>) {
  bodyNow = mockBody(body);
  const ref = createNavigationContainerRef<LiftingStackParamList>();
  render(
    <ToastProvider>
      <ServicesContext.Provider value={mockServices({ body: bodyNow })}>
        <NavigationContainer ref={ref}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Exercise" component={Exercise} initialParams={{ id }} />
            <Stack.Screen name="Workout" component={View} />
          </Stack.Navigator>
        </NavigationContainer>
      </ServicesContext.Provider>
    </ToastProvider>,
  );
  // The body is read before the other exercises are drawn
  await settle();
  return ref;
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 50)));
const go = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await settle();
};
const tab = (name: string) => screen.getByRole("tab", { name });
const muscles = () => fireEvent.press(tab("Muscles"));
const title = (name: string) => screen.queryByRole("header", { name });
const picture = () => screen.getByRole("image", { name: /./ });
const movement = () => screen.UNSAFE_getAllByProps({ testID: "movement" })[0]!;
/** The names of the rows, from the top. */
const rows = () =>
  screen
    .getAllByRole("button")
    .map((row) => String(row.props.accessibilityLabel))
    .filter((label) => label !== "Back" && label !== "Add to favorites");
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, any>;

beforeEach(() => {
  animate.mockReset().mockResolvedValue();
  stop.mockReset().mockResolvedValue();
});

afterEach(() => {
  jest.spyOn(Reanimated, "useReducedMotion").mockRestore();
  act(() => Dimensions.set({ window, screen: window }));
});

describe("the animation", () => {
  test("plays in a place of a fixed size, with the still until it is loaded", async () => {
    await open("push-up");
    expect(movement().props).toMatchObject({
      source: animation("push-up"),
      placeholder: still("push-up"),
      placeholderContentFit: "contain",
      contentFit: "contain",
      autoplay: true,
    });
    expect(styleOf(movement())).toMatchObject({ width: "100%", aspectRatio: 4 / 3 });
  });

  test("its off-white paper is made as white as the tile", async () => {
    await open("push-up");
    expect(styleOf(movement()).filter).toEqual([{ brightness: 1.06 }]);
  });

  test("is one picture, which doesn't say the name again", async () => {
    await open("push-up");
    expect(picture().props.accessibilityLabel).toBe("Animation");
  });

  test("stands on its first frame with reduced motion", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    await open("push-up");
    expect(movement().props).toMatchObject({ source: animation("push-up"), autoplay: false });
    expect(animate).not.toHaveBeenCalled();
    expect(picture().props.accessibilityLabel).toBe("Animation");
  });

  test("stands still under another page, and plays again after Back", async () => {
    const ref = await open("push-up");
    await settle();
    stop.mockClear();
    act(() => ref.navigate("Workout"));
    await settle();
    expect(movement().props.autoplay).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    animate.mockClear();
    act(() => ref.goBack());
    await settle();
    expect(movement().props.autoplay).toBe(true);
    expect(animate).toHaveBeenCalledTimes(1);
  });
});

test("stops behind another app", async () => {
  let change!: (now: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    change = listener;
    return { remove() {} } as any;
  });
  await open("push-up");
  stop.mockClear();
  act(() => change("background"));
  expect(movement().props.autoplay).toBe(false);
  expect(stop).toHaveBeenCalledTimes(1);
  act(() => change("active"));
  expect(movement().props.autoplay).toBe(true);
});

describe("the equipment", () => {
  test("is drawn, with its name beside it", async () => {
    await open("barbell-bench-press");
    expect(screen.getByTestId("gear-bar", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Barbell, Bench")).toBeTruthy();
  });

  test("without equipment and without a drawing there are only the words", async () => {
    const none = CATALOG.find((each) => !each.equipment.length && !gearOf(each))!;
    await open(none.id);
    expect(equipmentOf(none)).toBe("No equipment");
    expect(screen.getByText("No equipment")).toBeTruthy();
    expect(screen.queryByTestId(/^gear-/, { includeHiddenElements: true })).toBeNull();
  });
});

describe("the tabs", () => {
  test("How to is open first and has the steps, numbered and in order", async () => {
    await open("barbell-bench-press");
    expect(tab("How to")).toBeSelected();
    expect(tab("Muscles")).not.toBeSelected();
    const { steps } = byId("barbell-bench-press")!;
    expect(steps).toHaveLength(4);
    const shown = screen.getAllByTestId("step").map((step) =>
      within(step)
        .getAllByText(/./)
        .map((text) => text.props.children),
    );
    expect(shown).toEqual(steps.map((step, i) => [`${i + 1}.`, step]));
  });

  test("they switch, and the body is drawn only when Muscles is open", async () => {
    await open("barbell-bench-press");
    expect(screen.queryByTestId("body")).toBeNull();
    muscles();
    expect(tab("Muscles")).toBeSelected();
    expect(screen.getByTestId("body")).toBeTruthy();
    expect(screen.queryAllByTestId("step")).toHaveLength(0);
    fireEvent.press(tab("How to"));
    expect(screen.queryByTestId("body")).toBeNull();
    expect(screen.getAllByTestId("step")).toHaveLength(4);
  });

  test("there are two, each at least 44 high, and nothing for what isn't there yet", async () => {
    await open("barbell-bench-press");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((each) => each.props.accessibilityLabel)).toEqual(["How to", "Muscles"]);
    for (const each of tabs) expect(styleOf(each).minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.queryByText(/history|routine|favorite/i)).toBeNull();
  });
});

describe("Muscles", () => {
  test("has the main and the helping muscles as words", async () => {
    await open("push-up");
    muscles();
    expect(screen.getByText("Main: Chest")).toBeTruthy();
    expect(screen.getByText("Helping: Front Delts, Triceps")).toBeTruthy();
    expect(screen.getByRole("image", { name: /^Main: chest\. Helping:/ })).toBeTruthy();
  });

  test("the dots have the colors of the body", async () => {
    await open("push-up");
    muscles();
    const fills = ["front chest", "back triceps"].map(
      (testID) => screen.UNSAFE_getAllByProps({ testID })[0]!.props.fill,
    );
    const dots = screen.getAllByTestId("dot").map((dot) => styleOf(dot).backgroundColor);
    expect(dots).toEqual(fills);
  });

  test("a dip and a row say where the upper arm goes", async () => {
    expect(JOINT_PLAIN["Shoulder flexion"]).toBe("Upper arm goes forward or up");
    expect(JOINT_PLAIN["Shoulder extension"]).toBe("Upper arm goes down or back");
  });

  test("leaves Helping out when no muscle helps", async () => {
    await open(CATALOG.find((each) => each.primary.length && !each.secondary.length)!.id);
    muscles();
    expect(screen.getByText(/^Main: /)).toBeTruthy();
    expect(screen.queryByText(/^Helping/)).toBeNull();
  });

  test("a reviewed exercise says in plain words what the joints do, with the name beside it", async () => {
    await open("leg-extension");
    muscles();
    expect(screen.getByText("Knee straightens")).toBeTruthy();
    expect(screen.getByText("Knee extension")).toBeTruthy();
    expect(screen.queryByText(NOT_CHECKED)).toBeNull();
  });

  test("one that isn't reviewed says so in one line", async () => {
    const { id } = CATALOG.find((each) => {
      const { joints, status } = biomech(each.id);
      return joints.length > 0 && status === "derived";
    })!;
    await open(id);
    muscles();
    for (const joint of biomech(id).joints) expect(screen.getByText(joint)).toBeTruthy();
    expect(screen.getAllByText(NOT_CHECKED)).toHaveLength(1);
  });

  test("without joint actions there is no list and no line about it", async () => {
    await open(CATALOG.find(({ id }) => !biomech(id).joints.length)!.id);
    muscles();
    expect(title("Joints")).toBeNull();
    expect(screen.queryByText(NOT_CHECKED)).toBeNull();
  });

  test("every joint action of the catalog has a plain sentence of its own", async () => {
    const joints = [...new Set(CATALOG.flatMap(({ id }) => biomech(id).joints))];
    const anatomy = /flexion|extension|adduction|abduction|rotation|plantar|dorsi/i;
    for (const joint of joints) {
      expect(JOINT_PLAIN[joint]).toMatch(/^[A-Z][a-z ]+$/);
      expect(JOINT_PLAIN[joint]).not.toMatch(anatomy);
    }
    expect(new Set(joints.map((joint) => JOINT_PLAIN[joint])).size).toBe(joints.length);
    expect(Object.keys(JOINT_PLAIN).toSorted()).toEqual(joints.toSorted());
  });
});

describe("other exercises", () => {
  test("the push-up has one easier and one harder", async () => {
    await open("push-up");
    expect(title("Easier and harder")).toBeTruthy();
    expect(rows().slice(0, 2)).toEqual(["Easier, Kneeling Push-Up", "Harder, Decline Push-Up"]);
  });

  test("the start of a ladder has only a harder one", async () => {
    await open("wall-push-up");
    expect(rows()[0]).toBe("Harder, Incline Push-Up");
    expect(screen.queryByText("Easier")).toBeNull();
  });

  test("an exercise without a ladder has no such section", async () => {
    await open("barbell-bench-press");
    expect(title("Easier and harder")).toBeNull();
    expect(title("Similar")).toBeTruthy();
  });

  test("Similar has the versions first, then others, and each exercise once", async () => {
    await open("push-up");
    const names = rows().map((label) => label.replace(/^(Easier|Harder), /, "").split(",")[0]);
    expect(names[2]).toBe("Band Push-Up");
    expect(names).toContain("Barbell Bench Press");
    expect(names.indexOf("Barbell Bench Press")).toBeGreaterThan(names.indexOf("Ring Push-Up"));
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain("Push-Up");
  });

  test("Similar has at most 8, with other movements among them", async () => {
    await open("barbell-bench-press");
    expect(rows()).toHaveLength(8);
    const family = familyOf("barbell-bench-press");
    const ids = rows().map((l) => CATALOG.find((e) => l.startsWith(`${e.name},`))!.id);
    expect(ids.some((id) => familyOf(id) !== family)).toBe(true);
  });

  test("two quick taps open one page", async () => {
    await open("barbell-bench-press");
    const row = screen.getAllByRole("button")[1]!;
    fireEvent.press(row);
    fireEvent.press(row);
    await settle();
    await go("Back");
    expect(title("Barbell Bench Press")).toBeTruthy();
  });

  test("has none that load an injured shoulder", async () => {
    await open("barbell-overhead-press");
    expect(title("Similar")).toBeTruthy();
    screen.unmount();
    await open("barbell-overhead-press", {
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
    });
    expect(title("Similar")).toBeNull();
  });

  test("without similar ones there is no section", async () => {
    await open("sleeper-stretch");
    expect(title("Similar")).toBeNull();
    expect(rows()).toEqual([]);
  });

  test("the page is drawn before it looks for similar ones", async () => {
    const drawn: boolean[] = [];
    const real = Similar.similar;
    const spy = jest.spyOn(Similar, "similar").mockImplementation((...args) => {
      // The animation starts in an effect, so after the first drawing.
      drawn.push(animate.mock.calls.length > 0);
      return real(...args);
    });
    await open("push-up");
    spy.mockRestore();
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn).not.toContain(false);
  });

  test("one opens its page, and Back returns to the page before, as it was", async () => {
    await open("push-up");
    muscles();
    await go(/^Barbell Bench Press,/);
    expect(title("Barbell Bench Press")).toBeTruthy();
    expect(tab("How to")).toBeSelected();
    await go(/^Dumbbell Bench Press,/);
    expect(title("Dumbbell Bench Press")).toBeTruthy();
    await go("Back");
    expect(title("Barbell Bench Press")).toBeTruthy();
    await go("Back");
    expect(title("Push-Up")).toBeTruthy();
    expect(tab("Muscles")).toBeSelected();
  });
});

test("an injury that starts on another page counts after Back", async () => {
  const ref = await open("cable-seated-row");
  const facePull = () => screen.queryByRole("button", { name: /^Cable Face Pull,/ });
  expect(facePull()).toBeTruthy();
  act(() => ref.navigate("Workout"));
  const from = { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" };
  await bodyNow.addInjury({ area: "shoulder", side: "right", cleared: null, from });
  act(() => ref.goBack());
  await settle();
  expect(facePull()).toBeNull();
});

describe("the longest name on a small phone", () => {
  const longest = CATALOG.toSorted((a, b) => b.name.length - a.name.length)[0]!;
  const openAt = async (fontScale: number) => {
    const small = { ...window, width: 320, height: 640, fontScale };
    act(() => Dimensions.set({ window: small, screen: small }));
    await open(longest.id);
    muscles();
  };
  const once = () => {
    expect(screen.getAllByText(longest.name, { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getAllByRole("header", { name: longest.name })).toHaveLength(1);
    expect(movement().props.accessibilityLabel).toBe("Animation");
  };
  const scrolled = () => within(screen.UNSAFE_getByType(ScrollView));

  test.each([1, 1.3])("is whole in the bar at a font scale of %d", async (scale) => {
    await openAt(scale);
    once();
    expect(screen.getByText(longest.name).props.numberOfLines).toBeUndefined();
    expect(scrolled().queryByText(longest.name)).toBeNull();
  });

  test.each([1.4, 2])(
    "is whole, on the page that scrolls, at a font scale of %d",
    async (scale) => {
      await openAt(scale);
      once();
      expect(scrolled().getByRole("header", { name: longest.name })).toBeTruthy();
      for (const text of screen.getAllByText(/./)) {
        expect(text.props.numberOfLines).toBeUndefined();
        expect(styleOf(text).height).toBeUndefined();
      }
    },
  );
});
