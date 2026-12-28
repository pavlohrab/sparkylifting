import { NavigationContainer } from "@react-navigation/native";
import { render, screen } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import type { ReactElement } from "react";
import * as ReactNative from "react-native";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { License } from "../src/screens/License";
import { Placeholder } from "../src/screens/Placeholder";
import { Settings } from "../src/screens/Settings";
import { Train } from "../src/screens/Train";
import { Welcome } from "../src/screens/Welcome";
import { mockServices } from "../src/services/mockServices";
import { ServicesContext } from "../src/services/types";
import { SheetHost } from "../src/ui/Sheet";
import { ToastProvider } from "../src/ui/Toast";

type Node = ReturnType<typeof screen.UNSAFE_getByType>;
const styleOf = (element: Node) =>
  (StyleSheet.flatten(element.props.style) ?? {}) as Record<string, unknown>;

const TOP = 52;
const show = (element: ReactElement, top = TOP) =>
  render(
    <SafeAreaInsetsContext.Provider value={{ top, bottom: 0, left: 0, right: 0 }}>
      <ServicesContext.Provider value={mockServices()}>
        <NavigationContainer>
          <ToastProvider>
            <SheetHost>{element}</SheetHost>
          </ToastProvider>
        </NavigationContainer>
      </ServicesContext.Provider>
    </SafeAreaInsetsContext.Provider>,
  );

const license = {
  route: { key: "a", name: "License", params: { title: "License", text: "Text" } },
  navigation: {},
} as unknown as Parameters<typeof License>[0];
const welcome = { navigation: {} } as unknown as Parameters<typeof Welcome>[0];

const NOW = { light: "#a9d8ef", dark: "#1c5270" };
const BG = { light: "#fff", dark: "#0c1e2b" };
const SCROLLING = [
  ["Welcome", <Welcome key="w" {...welcome} />, NOW],
  ["Train", <Train key="t" />, NOW],
  ["Settings", <Settings key="s" />, BG],
  ["License", <License key="l" {...license} />, BG],
] as const;

/** The views around an element, from the inside out. */
const around = (element: Node) => {
  const views: Node[] = [];
  for (let at = element.parent; at; at = at.parent) views.push(at);
  return views;
};

describe.each(["light", "dark"] as const)("the status bar in %s", (scheme) => {
  beforeEach(() => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test.each(SCROLLING)("%s scrolls below it", (_, element, color) => {
    show(element);
    const area = screen.UNSAFE_getByType(ScrollView);
    const cover = around(area).find((view) => styleOf(view).paddingTop === TOP);
    expect(cover && styleOf(cover).backgroundColor).toBe(color[scheme]);
    // What scrolls is the same under every status bar, so its room is there only once.
    const tops = (view: Node) =>
      view.findAll(() => true).map((part) => [styleOf(part).paddingTop, styleOf(part).marginTop]);
    const under52 = [area.props.contentContainerStyle, tops(area)];
    screen.unmount();
    show(element, 24);
    const area24 = screen.UNSAFE_getByType(ScrollView);
    expect([area24.props.contentContainerStyle, tops(area24)]).toEqual(under52);
  });

  test("Placeholder covers it too", () => {
    show(<Placeholder />);
    const covers = screen.UNSAFE_root.findAll((view) => styleOf(view).paddingTop === TOP);
    expect(covers.map((view) => styleOf(view).backgroundColor)).toContain(BG[scheme]);
  });
});

// Only what App.tsx shows as a screen. The other files of the folder are parts of one.
const APP = readFileSync(join(__dirname, "..", "src", "App.tsx"), "utf8");
const SCREENS = [...new Set([...APP.matchAll(/component=\{(\w+)\}/g)].map(([, name]) => name!))];
test.each(SCREENS.filter((name) => name !== "Tabs"))("%s is in a Screen", (name) => {
  const isCardio = name.startsWith("Cardio") && name !== "CardioRoutine";
  const folder = isCardio ? "cardio/screens" : "screens";
  const file = join(__dirname, "..", "src", folder, `${name}.tsx`);
  expect(readFileSync(file, "utf8")).toMatch(/<Screen[ />]/);
});
