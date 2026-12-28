import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { App } from "../src/App";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveSettings } from "../src/services/liveSettings";
import { mockConnection } from "../src/services/mockConnection";
import { mockServices } from "../src/services/mockServices";
import { mockSync } from "../src/services/mockSync";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { SyncStatus } from "../src/services/syncTypes";
import type { LiftingServices } from "../src/services/types";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
// The screens are the real ones, with a made-up server in place of the live services.
let mockMade: ((store: LocalStore) => LiftingServices) | null = null;
let mockKept: LiftingServices | null = null;
jest.mock("../src/services/LiveServices", () => ({
  LiveServices: ({ store, children }: { store: LocalStore; children: ReactNode }) => {
    const { ServicesContext: Context } = jest.requireActual("../src/services/types");
    mockKept ??= mockMade!(store);
    return <Context.Provider value={mockKept}>{children}</Context.Provider>;
  },
}));

const ADDRESS = "fitness.example";
const KEY = "made-up-key";
const PHONE = "Your workouts and routines on this phone go to SparkyFitness too.";
const KEY_GONE = "SparkyFitness doesn’t accept the key anymore. Add a new one.";
const READ_ONLY = "This key can’t save workouts. Add one with full access.";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
let connection = mockConnection();
let sync = mockSync();

/** A sync whose status a test can change. */
function fakeSync(start: Partial<SyncStatus> = {}) {
  let status = mockSync(start).status();
  const listeners = new Set<() => void>();
  return {
    now: jest.fn(async () => {}),
    status: () => status,
    onChange: (f: () => void) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    show: (next: Partial<SyncStatus>) =>
      act(async () => {
        status = { ...status, ...next };
        listeners.forEach((f) => f());
      }),
  };
}

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
  jest.mocked(openFile).mockImplementation(() => openStore(db));
  global.fetch = jest.fn();
  connection = mockConnection();
  sync = mockSync();
  mockKept = null;
  mockMade = (on) =>
    mockServices({ connection, sync, settings: liveSettings(on), routines: liveRoutines(on) });
});

afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  jest.restoreAllMocks();
  db.close();
});

const press = async (name: string) => {
  fireEvent.press(await screen.findByRole("button", { name }));
  // The screen and the tabs finish their change a moment later.
  await act(() => new Promise((done) => setTimeout(done, 50)));
};
const type = (address: string, key: string) => {
  fireEvent.changeText(screen.getByLabelText("Address"), address);
  fireEvent.changeText(screen.getByLabelText("API key"), key);
};
const fromWelcome = async () => {
  render(<App />);
  await press("Connect SparkyFitness");
};
const fromSettings = async () => {
  await store.write([{ kind: "setting", id: "started", value: true }]);
  render(<App />);
  await press("Settings");
};
const train = () => screen.findByText("You have no routines yet.");

describe("a connection that fails", () => {
  test.each([
    [{}, "other.example", KEY, "We can’t find this address"],
    [{}, ADDRESS, "wrong-key", "Your server doesn’t accept this key"],
    [{ offline: true }, ADDRESS, KEY, "Your phone has no internet"],
    [{ readOnly: true }, ADDRESS, KEY, "This key can only read"],
    [
      { version: "1.14.0" },
      ADDRESS,
      KEY,
      "This needs SparkyFitness 1.14.1 or newer. Update your server first.",
    ],
    [
      {},
      "http://fitness.example",
      KEY,
      "Use an address that starts with https://, so nobody can read your key on the way.",
    ],
  ])("%j, %s says why and keeps what was typed", async (start, address, key, text) => {
    connection = mockConnection(start);
    await fromWelcome();
    type(address, key);
    await press("Connect");
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByLabelText("Address").props.value).toBe(address);
    expect(screen.getByLabelText("API key").props.value).toBe(key);
    expect(await connection.account()).toBeNull();
    expect(await liveSettings(store).started()).toBe(false);
  });

  test("a phone that can't save says so, and the key is not logged", async () => {
    jest.spyOn(connection, "connect").mockRejectedValue(new Error(`no room for ${KEY}`));
    await fromWelcome();
    type(ADDRESS, KEY);
    await press("Connect");
    expect(screen.getByText("Your phone couldn’t save the connection")).toBeTruthy();
    expect(JSON.stringify(jest.requireMock("../src/log").addLog.mock.calls)).not.toContain(KEY);
  });

  test("an empty field asks for it, and nothing is tried", async () => {
    const connect = jest.spyOn(connection, "connect");
    await fromWelcome();
    await press("Connect");
    expect(screen.getByText("Enter the address of your server")).toBeTruthy();
    type(ADDRESS, "  ");
    await press("Connect");
    expect(screen.getByText("Paste your API key too")).toBeTruthy();
    expect(connect).not.toHaveBeenCalled();
  });
});

test("the keyboard neither corrects nor learns the address and the key", async () => {
  await fromWelcome();
  for (const label of ["Address", "API key"]) {
    expect(screen.getByLabelText(label).props).toMatchObject({
      autoCapitalize: "none",
      autoComplete: "off",
      autoCorrect: false,
    });
  }
  // Android learns nothing that is typed into this kind of field.
  expect(screen.getByLabelText("API key").props.keyboardType).toBe("visible-password");
});

describe("the line about what is on the phone", () => {
  test("is absent on a new phone", async () => {
    await fromWelcome();
    expect(screen.queryByText(PHONE)).toBeNull();
  });

  test("shows with a workout", async () => {
    sync = mockSync({ total: 1 });
    await fromWelcome();
    expect(await screen.findByText(PHONE)).toBeTruthy();
  });

  test("shows with a routine", async () => {
    await liveRoutines(store).save({
      id: "r1",
      name: "Push",
      folder: null,
      sport: "lift",
      exercises: [],
    });
    await fromWelcome();
    expect(await screen.findByText(PHONE)).toBeTruthy();
  });
});

test("a server that doesn’t answer in time says what to check", async () => {
  jest.spyOn(connection, "connect").mockResolvedValue({ ok: false, reason: "silent" });
  await fromWelcome();
  type(ADDRESS, KEY);
  await press("Connect");
  expect(screen.getByText("Your server doesn’t answer")).toBeTruthy();
  expect(screen.getByText("Check the address, or try again in a minute.")).toBeTruthy();
});

test("from Welcome it opens Train, starts a sync, and Welcome stays away", async () => {
  const fake = fakeSync();
  // Nobody waits for the sync.
  fake.now.mockReturnValue(new Promise(() => {}));
  sync = fake;
  await fromWelcome();
  type(ADDRESS, KEY);
  await press("Connect");
  await train();
  expect(screen.queryByLabelText("API key")).toBeNull();
  expect(screen.queryByText("Your workouts are saved on your server.")).toBeNull();
  expect(fake.now).toHaveBeenCalledTimes(1);
  screen.unmount();

  render(<App />);
  await train();
});

/** A connect that a test lets end. */
const heldConnect = () => {
  const connect = connection.connect;
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  jest.spyOn(connection, "connect").mockImplementation(async (address, key) => {
    await held;
    return connect(address, key);
  });
  return () => act(() => new Promise<void>((done) => (go(), setTimeout(done, 50))));
};

test("Back while it connects from Welcome: it still opens Train when it succeeds", async () => {
  const end = heldConnect();
  await fromWelcome();
  type(ADDRESS, KEY);
  await press("Connect");
  await press("Back");
  expect(screen.getByRole("button", { name: "Start training" })).toBeTruthy();
  await end();
  await train();
  expect(screen.queryByRole("button", { name: "Start training" })).toBeNull();
  expect(await liveSettings(store).started()).toBe(true);
});

test("Back while it connects from Settings changes nothing on the screen", async () => {
  const end = heldConnect();
  await fromSettings();
  await press("Connect SparkyFitness");
  type(ADDRESS, KEY);
  await press("Connect");
  await press("Back");
  await end();
  expect(screen.getByRole("header", { name: "Settings" })).toBeTruthy();
  expect(screen.queryByLabelText("API key")).toBeNull();
});

test("the key is gone after Back and coming in again", async () => {
  await fromWelcome();
  type(ADDRESS, KEY);
  await press("Back");
  await press("Connect SparkyFitness");
  expect(screen.getByLabelText("API key").props.value).toBe("");
});

test("from Settings it goes back, and Settings shows Disconnect at once", async () => {
  await fromSettings();
  await press("Connect SparkyFitness");
  type(ADDRESS, KEY);
  await press("Connect");
  expect(await screen.findByRole("header", { name: "Settings" })).toBeTruthy();
  expect(screen.queryByLabelText("API key")).toBeNull();
  expect(await screen.findByRole("button", { name: "Disconnect" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Connect SparkyFitness" })).toBeNull();
});

test("Disconnect asks once, keeps the routines, and offers to connect again", async () => {
  connection = mockConnection({ connected: true });
  const disconnect = jest.spyOn(connection, "disconnect");
  await liveRoutines(store).save({
    id: "r1",
    name: "Push",
    folder: null,
    sport: "lift",
    exercises: [],
  });
  await fromSettings();
  await press("Disconnect");
  expect(screen.getByText("Your workouts stay on this phone.")).toBeTruthy();
  await press("Stay connected");
  expect(disconnect).not.toHaveBeenCalled();

  await press("Disconnect");
  const buttons = screen.getAllByRole("button", { name: "Disconnect" });
  fireEvent.press(buttons[buttons.length - 1]!);
  expect(await screen.findByRole("button", { name: "Connect SparkyFitness" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
  expect(disconnect).toHaveBeenCalledTimes(1);
  await press("Train");
  expect(await screen.findByText("Push")).toBeTruthy();
});

test("a phone that can't disconnect says so, and stays connected", async () => {
  connection = mockConnection({ connected: true });
  jest.spyOn(connection, "disconnect").mockRejectedValue(new Error("locked"));
  await fromSettings();
  await press("Disconnect");
  const buttons = screen.getAllByRole("button", { name: "Disconnect" });
  fireEvent.press(buttons[buttons.length - 1]!);
  expect(await screen.findByText("We couldn’t disconnect. Try again.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
});

test.each([
  ["key", KEY_GONE],
  ["readonly", READ_ONLY],
] as const)(
  "state %s shows in Settings, without a dialog, and opens Connect",
  async (state, text) => {
    connection = mockConnection({ connected: true });
    const fake = fakeSync();
    sync = fake;
    await fromSettings();
    expect(screen.queryByText(text)).toBeNull();
    await fake.show({ state });
    expect(screen.getByRole("button", { name: text })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stay connected" })).toBeNull();
    await press(text);
    expect(screen.getByLabelText("API key")).toBeTruthy();
  },
);

test("a key that stopped working: the address is filled in and the key is empty", async () => {
  connection = mockConnection({ connected: true });
  sync = mockSync({ state: "key" });
  await fromSettings();
  await press(KEY_GONE);
  expect(screen.getByLabelText("Address").props.value).toBe("https://fitness.example");
  expect(screen.getByLabelText("API key").props.value).toBe("");
});

test("Settings says when everything is in SparkyFitness", async () => {
  connection = mockConnection({ connected: true });
  sync = mockSync({ state: "done", sent: 2, total: 2 });
  await fromSettings();
  expect(await screen.findByText("All saved workouts are in SparkyFitness.")).toBeTruthy();
});

test("Settings without a server says nothing about a sync", async () => {
  sync = mockSync({ total: 2 });
  await fromSettings();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Connect SparkyFitness" })).toBeTruthy(),
  );
  expect(screen.queryByText(/in SparkyFitness/)).toBeNull();
});
