import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { App } from "../src/App";
import { Settings } from "../src/screens/Settings";
import type { Backup } from "../src/services/backupTypes";
import { mockBackup } from "../src/services/mockBackup";
import { mockWorkout } from "../src/services/mockWorkout";
import type { Db } from "../src/services/store/db";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running } from "../src/services/workoutTypes";
import type { Server } from "../src/sync/http";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const mockServer = jest.fn(async (): Promise<Server | null> => null);
jest.mock("../src/sync/http", () => ({
  ...jest.requireActual("../src/sync/http"),
  savedServer: () => mockServer(),
}));

let mockDb: Db;
jest.mock("../src/services/store/openFile", () => ({
  openFile: async () => jest.requireActual("../src/services/store/openStore").openStore(mockDb),
  openDb: async () => mockDb,
}));

const mockFiles = new Map<string, string>();
jest.mock("expo-file-system", () => {
  const uriOf = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  class Directory {
    uri: string;
    exists = true;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts);
    }
    create() {}
    delete() {
      for (const uri of mockFiles.keys()) if (uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = uriOf(parts);
    }
    get size() {
      return mockFiles.get(this.uri)?.length ?? 0;
    }
    create() {}
    write(text: string) {
      mockFiles.set(this.uri, text);
    }
    text = async () => mockFiles.get(this.uri);
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  return { Directory, File, Paths: { cache: { uri: "file:///cache" } } };
});
const mockShare = jest.fn(async (_uri: string, _options: unknown) => {});
jest.mock("expo-sharing", () => ({
  shareAsync: (uri: string, options: unknown) => mockShare(uri, options),
}));
const mockPick = jest.fn();
jest.mock("expo-document-picker", () => ({ getDocumentAsync: () => mockPick() }));

const button = (name: string) => screen.getByRole("button", { name });
const press = async (name: string) => {
  fireEvent.press(button(name));
  await moment();
};
const toast = () => within(screen.getByTestId("toast"));

const row = (id: string, deleted = false) => ({
  kind: "workout" as const,
  id,
  value: deleted ? null : { id },
  shape: 1,
  change: 1,
  deleted,
});
const COPY: Backup = {
  app: "sparkylifting",
  version: 1,
  rows: [row("a"), row("b"), row("c", true)],
  links: [],
  unreadable: [{ kind: "workout", id: "d", shape: 1, change: 1, text: "{", link: null }],
};

describe("in Settings", () => {
  test("Bring a copy back asks first, with the number of workouts, and Cancel changes nothing", async () => {
    const backup = mockBackup(COPY);
    drawScreen(Settings, {}, { backup });
    await press("Bring a copy back");
    expect(
      screen.getByText("This replaces your workouts and routines on this phone."),
    ).toBeTruthy();
    expect(
      screen.getByText("Injuries and pains that you added after the copy are removed too."),
    ).toBeTruthy();
    expect(screen.getByText("The copy has 3 workouts.")).toBeTruthy();
    expect(backup.done.broughtBack).toEqual([]);
    await press("Cancel");
    expect(backup.done.broughtBack).toEqual([]);

    await press("Bring a copy back");
    await press("Replace");
    expect(backup.done.broughtBack).toEqual([COPY]);
  });

  test.each([
    ["newer" as const, "Update SparkyLifting to open this copy."],
    ["broken" as const, "This file isn't a copy from SparkyLifting."],
  ])("a file that is %s is said, and nothing is asked", async (problem, text) => {
    drawScreen(Settings, {}, { backup: mockBackup({ problem }) });
    await press("Bring a copy back");
    expect(toast().getByText(text)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
  });

  test("nothing chosen asks and says nothing", async () => {
    drawScreen(Settings, {}, { backup: mockBackup(null) });
    await press("Bring a copy back");
    expect(screen.queryByTestId("toast")).toBeNull();
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
  });

  test("during a workout no copy can be brought back, and it can after it", async () => {
    let running: Running | null = {} as Running;
    let tell = () => {};
    const workout = {
      ...mockWorkout(),
      running: () => running,
      onChange: (f: () => void) => {
        tell = f;
        return () => {};
      },
    };
    const backup = mockBackup(COPY);
    drawScreen(Settings, {}, { backup, workout });
    expect(button("Bring a copy back")).toBeDisabled();
    await press("Bring a copy back");
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    await press("Save a copy");
    expect(backup.done.saved).toBe(1);

    running = null;
    act(() => tell());
    expect(button("Bring a copy back")).not.toBeDisabled();
  });

  test("a copy that isn't saved is said", async () => {
    const backup = { ...mockBackup(), save: () => Promise.reject(new Error("disk is full")) };
    drawScreen(Settings, {}, { backup });
    await press("Save a copy");
    expect(toast().getByText("The copy couldn't be saved. Try again.")).toBeTruthy();
  });

  test("both can be tapped on at least 48", () => {
    drawScreen(Settings);
    for (const name of ["Save a copy", "Bring a copy back"])
      expect(StyleSheet.flatten(button(name).props.style).minHeight).toBeGreaterThanOrEqual(48);
  });
});

describe("in the app", () => {
  let db: ReturnType<typeof createRawTestDb>;
  let store: LocalStore;

  beforeEach(async () => {
    mockFiles.clear();
    mockShare.mockClear();
    db = createRawTestDb();
    mockDb = { ...db };
    store = await openStore(db);
    await store.write([
      { kind: "setting", id: "started", value: true },
      { kind: "workout", id: "w1", value: { id: "w1", date: "2026-01-05" } },
    ]);
    render(<App />);
    await screen.findByText("You have no routines yet.");
    await press("Settings");
  });
  afterEach(() => {
    screen.unmount();
    db.close();
  });

  test("Save a copy shares one file, and bringing it back gives the same data on Train", async () => {
    await press("Save a copy");
    await press("Save a copy");
    expect(mockShare).toHaveBeenCalledTimes(2);
    const [uri] = mockShare.mock.calls[1]!;
    expect(uri).toMatch(/\/sparkylifting-\d{4}-\d{2}-\d{2}\.json$/);
    expect([...mockFiles.keys()]).toEqual([uri]);

    const before = await store.rows();
    await store.write([
      { kind: "workout", id: "w1", value: null },
      { kind: "workout", id: "w2", value: { id: "w2", date: "2026-01-06" } },
    ]);
    mockFiles.set("file:///cache/picked.json", mockFiles.get(uri)!);
    mockPick.mockResolvedValue({ assets: [{ uri: "file:///cache/picked.json" }] });
    await press("Bring a copy back");
    expect(screen.getByText("The copy has 1 workout.")).toBeTruthy();
    expect(await store.get("workout", "w2")).not.toBeNull();
    await press("Replace");
    await moment();
    expect((await store.rows()).filter(({ kind }) => kind === "workout")).toEqual(
      before.filter(({ kind }) => kind === "workout"),
    );
    expect(screen.getByRole("button", { name: "Train", selected: true })).toBeTruthy();
    expect(mockFiles.has("file:///cache/picked.json")).toBe(false);
  });

  test("Save a copy leaves out the address and the key of the saved server", async () => {
    const server = { address: "https://fitness.example", key: "made-up-key-123" };
    await store.write([{ kind: "routine", id: "r", value: { note: Object.values(server) } }]);
    mockServer.mockResolvedValue(server);
    await press("Save a copy");
    mockServer.mockResolvedValue(null);
    const [text] = [...mockFiles.values()];
    expect(text).toContain('"note"');
    expect(text).not.toContain("fitness.example");
    expect(text).not.toContain(server.key);
  });

  test("a copy that can't be brought back is said, and the old data stays", async () => {
    await press("Save a copy");
    const [text] = [...mockFiles.values()];
    mockFiles.set("picked", text!);
    mockPick.mockResolvedValue({ assets: [{ uri: "picked" }] });
    await store.write([{ kind: "workout", id: "w2", value: { id: "w2", date: "2026-01-06" } }]);
    const before = await store.rows();
    await press("Bring a copy back");
    mockDb.transaction = async (task) => {
      mockDb.transaction = db.transaction;
      return db.transaction(async (tx) => {
        await task(tx);
        throw new Error("cut off");
      });
    };
    await press("Replace");
    await moment();
    expect(toast().getByText("The copy couldn't be brought back. Try again.")).toBeTruthy();
    expect(await store.rows()).toEqual(before);
  });

  test("a copy with nonsense in every kind doesn't stop the app", async () => {
    const KINDS = ["setting", "own-exercise", "routine", "draft", "plan", "workout", "mark"];
    const more = ["injury", "hold", "snapshot", "program", "comeback"];
    const NONSENSE = [5, "x", [], {}, { exercises: 3, order: 1, date: 7 }];
    const ids = ["choice-today", "current", "reminders", "swim-level", "x"];
    const rows = [...KINDS, ...more].flatMap((kind) =>
      ids.map((id, i) => ({
        ...{ kind, id, value: NONSENSE[i], shape: 1, change: 1, deleted: false },
      })),
    );
    rows.push({
      kind: "setting",
      id: "started",
      value: true as never,
      shape: 1,
      change: 1,
      deleted: false,
    });
    const text = { app: "sparkylifting", version: 1, rows, links: [], unreadable: [] };
    mockFiles.set("picked", JSON.stringify(text));
    mockPick.mockResolvedValue({ assets: [{ uri: "picked" }] });
    await press("Bring a copy back");
    await press("Replace");
    await moment();
    for (const name of ["Exercises", "Progress", "Settings", "Train"]) await press(name);
    expect(screen.getByRole("button", { name: "Train", selected: true })).toBeTruthy();
  });
});
