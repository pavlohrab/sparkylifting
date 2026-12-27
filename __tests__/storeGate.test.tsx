import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { addLog } from "../src/log";
import { liveSettings } from "../src/services/liveSettings";
import { openStore, StoreTooNewError } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { StoreGate } from "../src/StoreGate";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-sqlite", () => ({}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

beforeEach(() => jest.mocked(addLog).mockClear());

const never = () => {
  throw new Error("drawn without a store");
};

it("asks for an update when the file is newer", async () => {
  render(<StoreGate open={() => Promise.reject(new StoreTooNewError(3))}>{never}</StoreGate>);
  const text = await screen.findByText("Update SparkyLifting to open your workouts.");
  expect(StyleSheet.flatten(text.props.style)).toMatchObject({ color: "#12344d" });
  expect(addLog).not.toHaveBeenCalled();
});

it("says that the workouts did not open, and logs why", async () => {
  render(<StoreGate open={() => Promise.reject(new Error("disk I/O error"))}>{never}</StoreGate>);
  await screen.findByText("Your workouts didn't open. Close SparkyLifting and open it again.");
  expect(addLog).toHaveBeenCalledTimes(1);
  expect(addLog).toHaveBeenCalledWith(expect.stringContaining("disk I/O error"), "ERROR");
});

it("draws nothing until the store is open, and opens it once", async () => {
  const db = createRawTestDb();
  const store = await openStore(db);
  let ready: (store: LocalStore) => void = () => {};
  const open = jest.fn(() => new Promise<LocalStore>((resolve) => (ready = resolve)));
  const seen: LocalStore[] = [];
  // New functions each time, as a parent that renders again gives them.
  const tree = () => (
    <StoreGate open={() => open()}>
      {(opened) => {
        seen.push(opened);
        return <Text>Train</Text>;
      }}
    </StoreGate>
  );
  const { rerender, toJSON } = render(tree());
  rerender(tree());
  expect(toJSON()).toBeNull();

  await act(async () => ready(store));
  expect(screen.getByText("Train")).toBeTruthy();
  rerender(tree());
  expect(new Set(seen)).toEqual(new Set([store]));
  expect(open).toHaveBeenCalledTimes(1);
  db.close();
});

it("remembers that the person has started after a second open", async () => {
  const db = createRawTestDb();
  await liveSettings(await openStore(db)).setStarted();
  const again = await openStore(db);
  expect(await liveSettings(again).started()).toBe(true);
  expect(await again.get("setting", "started")).toBe(true);
  db.close();
});
