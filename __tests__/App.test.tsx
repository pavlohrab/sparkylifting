import { act, render, screen } from "@testing-library/react-native";
import * as NavigationBar from "expo-navigation-bar";
import * as SplashScreen from "expo-splash-screen";
import React from "react";
import { Linking, StatusBar, StyleSheet, useColorScheme } from "react-native";
import { App } from "../src/App";
import { liveConnection } from "../src/services/liveConnection";
import { openFile } from "../src/services/store/openFile";
import { openStore, StoreTooNewError } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/services/liveConnection", () => {
  const onStart = jest.fn(async () => {});
  return { liveConnection: () => ({ onStart }) };
});
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(),
}));

// The file of the app has loaded once, before any test.
const keptAtLoad = jest.mocked(SplashScreen.preventAutoHideAsync).mock.calls.length;

beforeEach(() => {
  jest.mocked(SplashScreen.hideAsync).mockClear();
  jest.mocked(NavigationBar.setStyle).mockClear();
  jest.mocked(useColorScheme).mockReturnValue("light");
});

test("the splash screen stays from the moment that the file loads", () => {
  expect(keptAtLoad).toBe(1);
});

test("the splash screen goes once, after the answer of started()", async () => {
  const store = await openStore(createRawTestDb());
  let opened: (store: LocalStore) => void = () => {};
  let answer: (value: boolean) => void = () => {};
  jest.mocked(openFile).mockReturnValue(new Promise((resolve) => (opened = resolve)));
  const get = jest
    .spyOn(store, "get")
    .mockReturnValue(new Promise<any>((resolve) => (answer = resolve)));

  render(<App />);
  await act(async () => {});
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

  await act(async () => opened(store));
  expect(get.mock.calls).toEqual([["setting", "started"]]);
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  expect(screen.queryByText("SparkyLifting")).toBeNull();

  await act(async () => answer(false));
  await screen.findByText("SparkyLifting");
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  // The theme is read before the screens show
  expect(get.mock.calls).toEqual([
    ["setting", "started"],
    ["setting", "training"],
  ]);
});

test("the splash screen waits for the running workout, but not forever", async () => {
  jest.useFakeTimers();
  const store = await openStore(createRawTestDb());
  jest.spyOn(store, "row").mockReturnValue(new Promise(() => {}));
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  await act(async () => {});
  await act(async () => jest.advanceTimersByTime(1000));
  expect(screen.queryByText("SparkyLifting")).toBeNull();
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

  await act(async () => jest.advanceTimersByTime(10_000));
  await act(async () => {});
  expect(screen.getByText("SparkyLifting")).toBeTruthy();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

test("the app opens when the running workout can't be read", async () => {
  const store = await openStore(createRawTestDb());
  jest.spyOn(store, "row").mockRejectedValue(new Error("disk I/O error"));
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  await screen.findByText("SparkyLifting");
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test("the splash screen stays until the navigation has its start address", async () => {
  jest.useFakeTimers();
  let address: (url: null) => void = () => {};
  jest.spyOn(Linking, "getInitialURL").mockReturnValue(new Promise((r) => (address = r)));
  jest.mocked(openFile).mockResolvedValue(await openStore(createRawTestDb()));
  render(<App />);
  await act(async () => {});
  expect(screen.queryByText("SparkyLifting")).toBeNull();
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

  await act(async () => address(null));
  expect(screen.getByText("SparkyLifting")).toBeTruthy();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

// Making it takes a while, and a tap has to go first.
test("the Exercises tab is made early in a transition", async () => {
  jest.useFakeTimers();
  const store = await openStore(createRawTestDb());
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockResolvedValue(store);
  const later: (() => void)[] = [];
  const transition = jest
    .spyOn(React, "startTransition")
    .mockImplementation((run) => void later.push(run as () => void));
  render(<App />);
  await act(async () => {});
  const field = () => screen.queryByLabelText("Search exercises", { includeHiddenElements: true });
  await act(async () => jest.advanceTimersByTime(1000));
  expect(field()).toBeNull();
  await act(async () => later.forEach((run) => run()));
  expect(field()).toBeTruthy();
  transition.mockRestore();
  jest.useRealTimers();
});

test("a slow answer of started() keeps the splash screen and never opens Welcome", async () => {
  jest.useFakeTimers();
  const store = await openStore(createRawTestDb());
  let answer: (value: boolean) => void = () => {};
  jest.spyOn(store, "get").mockReturnValue(new Promise<any>((resolve) => (answer = resolve)));
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  await act(async () => {});
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(screen.queryByText("SparkyLifting")).toBeNull();
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

  await act(async () => answer(true));
  expect(screen.getByText("You have no routines yet.")).toBeTruthy();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

test("when started() fails, the app says so and doesn't open Welcome", async () => {
  const store = await openStore(createRawTestDb());
  jest.spyOn(store, "get").mockRejectedValue(new Error("disk I/O error"));
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  await screen.findByText("Your workouts didn't open. Close SparkyLifting and open it again.");
  expect(screen.queryByText("SparkyLifting")).toBeNull();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test("the connection starts once, and the app doesn't wait for it", async () => {
  const store = await openStore(createRawTestDb());
  const { onStart } = liveConnection(store);
  jest
    .mocked(onStart)
    .mockClear()
    .mockReturnValue(new Promise(() => {}));
  jest.mocked(openFile).mockResolvedValue(store);
  const { rerender } = render(<App />);
  await screen.findByText("SparkyLifting");
  rerender(<App />);
  expect(onStart).toHaveBeenCalledTimes(1);
});

test.each([
  [new StoreTooNewError(3), "Update SparkyLifting to open your workouts."],
  [
    new Error("disk I/O error"),
    "Your workouts didn't open. Close SparkyLifting and open it again.",
  ],
])("the splash screen makes room for our text after %s", async (error, text) => {
  jest.mocked(openFile).mockRejectedValue(error);
  render(<App />);
  await screen.findByText(text);
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test.each([
  ["light", "dark", "dark-content"],
  ["dark", "light", "light-content"],
] as const)("in %s the buttons of the phone are %s", async (scheme, buttons, bar) => {
  jest.mocked(useColorScheme).mockReturnValue(scheme);
  jest.mocked(openFile).mockResolvedValue(await openStore(createRawTestDb()));
  render(<App />);
  await screen.findByText("SparkyLifting");
  expect(NavigationBar.setStyle).toHaveBeenLastCalledWith(buttons);
  expect(screen.UNSAFE_getByType(StatusBar).props.barStyle).toBe(bar);
});

test("in dark, the navigation has our background", async () => {
  jest.mocked(useColorScheme).mockReturnValue("dark");
  const store = await openStore(createRawTestDb());
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  let view = (await screen.findByText("You have no routines yet.")).parent;
  const background = () => StyleSheet.flatten(view?.props.style)?.backgroundColor;
  while (view && background() === undefined) view = view.parent;
  expect(background()).toBe("#0c1e2b");
});
