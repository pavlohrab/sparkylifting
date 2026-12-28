import { act, fireEvent, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { Settings } from "../src/screens/Settings";
import type { HealthServices } from "../src/services/healthTypes";
import { mockHealth } from "../src/services/mockHealth";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const QUESTION = "Does the SparkyFitness app already write your workouts?";
const TWICE =
  "The SparkyFitness app wrote workouts in the last 30 days. If it still does, they can be there twice. Stop it there, or turn this off.";
const ALLOW =
  "Allow SparkyLifting to read and write exercise in Health Connect. Then turn this on.";

afterEach(() => jest.restoreAllMocks());

async function draw(health: HealthServices) {
  drawScreen(Settings, {}, { health });
  await act(async () => {});
}

const row = () => screen.getByRole("switch", { name: "Health Connect" });
const isOn = () => row().props.accessibilityState.checked;
const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const flip = async () => {
  fireEvent.press(row());
  await act(async () => {});
};

test("the row is off at first, and turning it on asks about the SparkyFitness app", async () => {
  const health = mockHealth();
  const turnOn = jest.spyOn(health, "turnOn");
  await draw(health);
  expect(isOn()).toBe(false);
  expect(screen.queryByText(QUESTION)).toBeNull();
  await flip();
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(turnOn).not.toHaveBeenCalled();
});

test("Yes leaves it off", async () => {
  const health = mockHealth();
  const turnOn = jest.spyOn(health, "turnOn");
  await draw(health);
  await flip();
  await press("Yes, leave it off");
  expect(turnOn).not.toHaveBeenCalled();
  expect(isOn()).toBe(false);
  expect(screen.queryByText(QUESTION)).toBeNull();
});

test("No turns it on, and a tap turns it off without a question", async () => {
  const health = mockHealth();
  await draw(health);
  await flip();
  await press("No, turn it on");
  expect(isOn()).toBe(true);
  expect(screen.queryByText(TWICE)).toBeNull();
  await flip();
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(isOn()).toBe(false);
  expect(await health.isOn()).toBe(false);
});

test("records of the SparkyFitness app warn that every workout would be there twice", async () => {
  await draw(mockHealth({ otherAppWrites: async () => true }));
  await flip();
  await press("No, turn it on");
  expect(screen.getByText(TWICE)).toBeTruthy();
});

test("a refused permission says how to give it later", async () => {
  await draw(mockHealth({ turnOn: async () => "refused" }));
  await flip();
  await press("No, turn it on");
  expect(isOn()).toBe(false);
  expect(screen.getByText(ALLOW)).toBeTruthy();
});

test("a permission taken away later shows the switch off until it is given again", async () => {
  let access: "allowed" | "refused" = "refused";
  let back: (state: AppStateStatus) => void = () => {};
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    back = listener;
    return { remove: jest.fn() };
  });
  await draw(mockHealth({ isOn: async () => true, access: async () => access }));
  expect(isOn()).toBe(false);
  expect(screen.getByText(ALLOW)).toBeTruthy();
  access = "allowed";
  await act(async () => back("active"));
  expect(isOn()).toBe(true);
  expect(screen.queryByText(ALLOW)).toBeNull();
});

test("a phone without Health Connect has no row", async () => {
  await draw(mockHealth({ access: async () => "missing" }));
  expect(screen.queryByRole("switch", { name: "Health Connect" })).toBeNull();
});

test("a failure says to try again", async () => {
  await draw(
    mockHealth({
      turnOn: async () => {
        throw new Error("broken");
      },
    }),
  );
  await flip();
  await press("No, turn it on");
  expect(screen.getByText("Health Connect couldn’t be changed. Try again.")).toBeTruthy();
  expect(isOn()).toBe(false);
});

test("a button opens Health Connect where the permission is given", async () => {
  const health = mockHealth({ turnOn: async () => "refused" });
  const open = jest.spyOn(health, "openSettings");
  await draw(health);
  await flip();
  await press("No, turn it on");
  await press("Open Health Connect");
  expect(open).toHaveBeenCalledTimes(1);
});

test("Health Connect that doesn’t open says where to find it", async () => {
  await draw(
    mockHealth({
      turnOn: async () => "refused",
      openSettings: () => {
        throw new Error("no activity");
      },
    }),
  );
  await flip();
  await press("No, turn it on");
  await press("Open Health Connect");
  expect(
    screen.getByText("Health Connect didn’t open. Open it in your phone’s settings."),
  ).toBeTruthy();
});

test("it is on, and goes off with a tap, while the other app is still looked for", async () => {
  const health = mockHealth({ otherAppWrites: () => new Promise<boolean>(() => {}) });
  await draw(health);
  await flip();
  await press("No, turn it on");
  expect(isOn()).toBe(true);
  await flip();
  expect(isOn()).toBe(false);
  expect(await health.isOn()).toBe(false);
});

test("turned off, it shows off also when Health Connect can’t be read after it", async () => {
  const health = mockHealth();
  await draw(health);
  await flip();
  await press("No, turn it on");
  jest.spyOn(health, "access").mockRejectedValue(new Error("broken"));
  await flip();
  expect(isOn()).toBe(false);
});
