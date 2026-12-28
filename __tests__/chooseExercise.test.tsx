import { NavigationContainer } from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { DeviceEventEmitter, Dimensions, FlatList, StyleSheet, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as SafeArea from "react-native-safe-area-context";
import * as Labels from "../src/catalog/labels";
import { byId, CATALOG } from "../src/catalog/types";
import { type OwnExercise, routineExercise } from "../src/core/routineTypes";
import type { LiftingStackParamList } from "../src/navigation";
import { ChooseExercise } from "../src/screens/ChooseExercise";
import { Exercise } from "../src/screens/Exercise";
import { mockExercises } from "../src/services/mockExercises";
import { mockServices } from "../src/services/mockServices";
import { ServicesContext } from "../src/services/types";
import { BehindSheet, SheetHost } from "../src/ui/Sheet";
import { ToastProvider } from "../src/ui/Toast";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const Stack = createNativeStackNavigator<LiftingStackParamList>();
const window = Dimensions.get("window");
const small = { width: 320, height: 640, scale: 2, fontScale: 2 };

const OWN: OwnExercise[] = [
  {
    id: "own-press",
    name: "Landmine Bench Twist",
    muscles: { main: ["chest"], helping: ["abs"] },
    equipment: ["barbell"],
    metric: "weight",
  },
  { id: "own-hold", name: "Wall Hold", muscles: null, equipment: [], metric: "duration" },
];

/** What the stand-in for the builder or the workout got, each time that it changed. */
const got = jest.fn();

function Before({ route, navigation }: NativeStackScreenProps<LiftingStackParamList, "Builder">) {
  const { name, params } = route;
  if (params) got(name, params);
  const choose = (one: boolean) => () =>
    navigation.navigate("ChooseExercise", { returnTo: name as "Builder", one });
  return (
    <>
      <Text>{name}</Text>
      <Text accessibilityRole="button" onPress={choose(false)}>
        Many
      </Text>
      <Text accessibilityRole="button" onPress={choose(true)}>
        One
      </Text>
    </>
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const wait = () => act(() => new Promise((done) => setTimeout(done, 50)));
const row = (name: string) =>
  screen.getByRole("checkbox", { name: new RegExp(`^${name}, .*(Barbell|Dumbbell|Cable|No)`) });
const mark = (name: string) => fireEvent.press(row(name));
const type = (text: string) =>
  fireEvent.changeText(screen.getByLabelText("Search exercises"), text);
const list = () => screen.UNSAFE_getByType(FlatList);
const names = (role = "checkbox") =>
  within(list())
    .queryAllByRole(role as "checkbox")
    .map((one) => String(one.props.accessibilityLabel).split(",")[0]);
const catalog = (name: string) => CATALOG.find((one) => one.name === name)!;
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, any>;
const keyboard = (height: number) =>
  act(() => {
    DeviceEventEmitter.emit(height ? "keyboardDidShow" : "keyboardDidHide", {
      endCoordinates: { height },
    });
  });

async function start({
  one = false,
  from = "Builder" as "Builder" | "Workout",
  exercises = mockExercises({ own: OWN }),
} = {}) {
  render(
    <GestureHandlerRootView>
      <ServicesContext.Provider value={mockServices({ exercises })}>
        <ToastProvider>
          <NavigationContainer>
            <SheetHost>
              <BehindSheet>
                <Stack.Navigator initialRouteName={from} screenOptions={{ headerShown: false }}>
                  <Stack.Screen
                    name="Builder"
                    component={Before}
                    initialParams={from === "Builder" ? { routineId: "r1" } : undefined}
                  />
                  <Stack.Screen name="Workout" component={Before as never} />
                  <Stack.Screen name="ChooseExercise" component={ChooseExercise} />
                  <Stack.Screen name="Exercise" component={Exercise} />
                </Stack.Navigator>
              </BehindSheet>
            </SheetHost>
          </NavigationContainer>
        </ToastProvider>
      </ServicesContext.Provider>
    </GestureHandlerRootView>,
  );
  press(one ? "One" : "Many");
  await wait();
  got.mockClear();
}

afterEach(() => {
  jest.restoreAllMocks();
  act(() => Dimensions.set({ window, screen: window }));
});

describe("choosing some", () => {
  beforeEach(() => start());

  test("they come back in the order of the taps, ready for a routine", async () => {
    type("bench press");
    mark("Dumbbell Bench Press");
    type("squat");
    mark("Barbell Back Squat");
    type("");
    mark("Wall Hold");
    press("Add 3 exercises");
    await wait();
    expect(screen.getByText("Builder")).toBeTruthy();
    expect(got).toHaveBeenLastCalledWith("Builder", {
      routineId: "r1",
      added: [
        routineExercise(catalog("Dumbbell Bench Press")),
        routineExercise(catalog("Barbell Back Squat")),
        routineExercise(OWN[1]!),
      ],
    });
  });

  test("a marked row has a check and is said as checked, and another tap takes it off", () => {
    type("bench press");
    const check = () =>
      within(row("Barbell Bench Press")).queryByTestId("check", { includeHiddenElements: true });
    expect(row("Barbell Bench Press")).not.toBeChecked();
    expect(check()).toBeNull();
    mark("Barbell Bench Press");
    expect(row("Barbell Bench Press")).toBeChecked();
    expect(check()).toBeTruthy();
    expect(row("Dumbbell Bench Press")).not.toBeChecked();
    mark("Barbell Bench Press");
    expect(row("Barbell Bench Press")).not.toBeChecked();
    expect(check()).toBeNull();
  });

  test("the button says how many, and does nothing at none", () => {
    type("bench press");
    expect(button("Add")).toBeDisabled();
    mark("Barbell Bench Press");
    expect(button("Add 1 exercise")).toBeEnabled();
    mark("Dumbbell Bench Press");
    expect(button("Add 2 exercises")).toBeEnabled();
    mark("Barbell Bench Press");
    mark("Dumbbell Bench Press");
    expect(button("Add")).toBeDisabled();
  });

  test("one that is taken off and marked again goes to the end", async () => {
    type("bench press");
    mark("Barbell Bench Press");
    mark("Dumbbell Bench Press");
    mark("Barbell Bench Press");
    mark("Barbell Bench Press");
    press("Add 2 exercises");
    await wait();
    expect(got.mock.lastCall![1].added.map(({ name }: { name: string }) => name)).toEqual([
      "Dumbbell Bench Press",
      "Barbell Bench Press",
    ]);
  });

  test("the page of an exercise opens without marking it, and Back keeps what is marked", async () => {
    type("bench press");
    mark("Barbell Bench Press");
    press("How to do Dumbbell Bench Press");
    await wait();
    expect(screen.getByRole("header", { name: "Dumbbell Bench Press" })).toBeTruthy();
    press("Back");
    await wait();
    expect(screen.getByLabelText("Search exercises").props.value).toBe("bench press");
    expect(row("Barbell Bench Press")).toBeChecked();
    expect(row("Dumbbell Bench Press")).not.toBeChecked();
    expect(button("Add 1 exercise")).toBeTruthy();
  });

  test("leaving asks nothing and brings nothing", async () => {
    type("bench press");
    mark("Barbell Bench Press");
    press("Back");
    await wait();
    expect(screen.getByText("Builder")).toBeTruthy();
    expect(got).not.toHaveBeenCalled();
  });

  test("two quick taps on the button bring them once", async () => {
    type("bench press");
    mark("Barbell Bench Press");
    const { onPress } = screen.UNSAFE_getByProps({ label: "Add 1 exercise", kind: "main" }).props;
    act(() => {
      onPress();
      onPress();
    });
    await wait();
    expect(got).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Builder")).toBeTruthy();
  });

  test("a tap draws only its own row again and doesn't scroll", () => {
    type("bench press");
    const drawn = jest.spyOn(Labels, "musclesOf");
    const scroll = jest.spyOn(FlatList.prototype, "scrollToOffset");
    mark("Dumbbell Bench Press");
    expect(drawn.mock.calls.map(([{ name }]) => name)).toEqual(["Dumbbell Bench Press"]);
    expect(scroll).not.toHaveBeenCalled();
  });

  test("the filters work as on the tab, and what they hide stays marked", async () => {
    type("bench press");
    mark("Barbell Bench Press");
    type("");
    press("Muscle");
    press("Hamstrings");
    press("Show 81 exercises");
    await wait();
    expect(names()).not.toContain("Barbell Bench Press");
    expect(button("Add 1 exercise")).toBeTruthy();
  });

  test("every target is at least 44 high", () => {
    type("bench press");
    for (const one of [...screen.getAllByRole("button"), ...screen.getAllByRole("checkbox")]) {
      const { minHeight, height } = styleOf(one);
      expect(minHeight ?? height).toBeGreaterThanOrEqual(44);
    }
    expect(styleOf(button("How to do Barbell Bench Press")).width).toBeGreaterThanOrEqual(44);
  });

  test("on a small screen with large text the title scrolls away", () => {
    const inList = () => within(list()).queryByText("Add exercises");
    expect(inList()).toBeNull();
    act(() => Dimensions.set({ window: small, screen: small }));
    expect(inList()).toBeTruthy();
    expect(within(list()).queryByRole("button", { name: "Add" })).toBeNull();
  });
});

describe("your own exercises", () => {
  beforeEach(() => start());

  test("stand above the others and count", () => {
    expect(names().slice(0, 2)).toEqual(["Landmine Bench Twist", "Wall Hold"]);
    expect(screen.getByText(`${CATALOG.length + 2} exercises`)).toBeTruthy();
  });

  test("are found by a part of the name, in any case", () => {
    type("BENCH t");
    expect(names()[0]).toBe("Landmine Bench Twist");
    expect(names()).not.toContain("Wall Hold");
    type("bench press");
    expect(names()).not.toContain("Landmine Bench Twist");
    type("  wall hold ");
    expect(names()[0]).toBe("Wall Hold");
  });

  test("follow the filters", async () => {
    press("Barbell");
    expect(names()[0]).toBe("Landmine Bench Twist");
    expect(names()).not.toContain("Wall Hold");
  });

  test("say what is known, and have no page yet", () => {
    expect(row("Landmine Bench Twist").props.accessibilityLabel).toBe(
      "Landmine Bench Twist, Chest, Barbell",
    );
    expect(row("Wall Hold").props.accessibilityLabel).toBe("Wall Hold, No equipment");
    expect(within(row("Wall Hold")).getByText("No equipment")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "How to do Wall Hold" })).toBeNull();
  });
});

test("the catalog is there when your own can't be read", async () => {
  const exercises = { ...mockExercises(), own: () => Promise.reject(new Error("no")) };
  await start({ exercises });
  expect(screen.getByText(`${CATALOG.length} exercises`)).toBeTruthy();
});

describe("choosing one", () => {
  test("a tap brings it back at once", async () => {
    await start({ one: true, from: "Workout" });
    expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    type("plank");
    const [name] = names("button");
    press(new RegExp(`^${name},`));
    await wait();
    expect(screen.getByText("Workout")).toBeTruthy();
    expect(got).toHaveBeenLastCalledWith("Workout", {
      added: [routineExercise(catalog(name!))],
    });
    expect(byId(got.mock.lastCall![1].added[0].catalogId)?.name).toBe(name);
  });

  test("two quick taps bring one", async () => {
    await start({ one: true });
    const { onPress } = screen.UNSAFE_getAllByProps({ typed: "" })[0]!.props;
    act(() => {
      onPress(catalog("Dumbbell Bench Press"));
      onPress(catalog("Barbell Bench Press"));
    });
    await wait();
    expect(got).toHaveBeenCalledTimes(1);
    expect(got.mock.lastCall![1].added[0].name).toBe("Dumbbell Bench Press");
  });

  test("the page of an exercise opens here too", async () => {
    await start({ one: true });
    type("bench press");
    press("How to do Dumbbell Bench Press");
    await wait();
    expect(screen.getByRole("header", { name: "Dumbbell Bench Press" })).toBeTruthy();
  });
});

test.each([false, true])(
  "nothing lies under the keyboard or the bar below, one: %s",
  async (one) => {
    jest
      .spyOn(SafeArea, "useSafeAreaInsets")
      .mockReturnValue({ top: 24, right: 0, bottom: 24, left: 0 });
    await start({ one });
    const free = () => styleOf(screen.getByTestId("foot")).paddingBottom;
    const inList = () => styleOf({ props: { style: list().props.contentContainerStyle } });
    expect(free()).toBe(24);
    // Android leaves the navigation bar out of the height.
    keyboard(312);
    expect(free()).toBe(312 + 24);
    // The list ends above it, so it adds nothing of its own.
    expect(inList().paddingBottom).toBe(24);
    keyboard(0);
    expect(free()).toBe(24);
  },
);

test("a tap with the keyboard open counts", async () => {
  await start();
  await waitFor(() => expect(list().props.keyboardShouldPersistTaps).toBe("handled"));
});

test("on a small screen with large text the button leaves its place to the results while typing", async () => {
  await start();
  keyboard(284);
  expect(button("Add")).toBeTruthy();
  act(() => Dimensions.set({ window: small, screen: small }));
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  keyboard(0);
  expect(button("Add")).toBeTruthy();
});
