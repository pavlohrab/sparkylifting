import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Text } from "react-native";
import { App } from "../src/App";
import { byId } from "../src/catalog/types";
import type { Routine } from "../src/core/routineTypes";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
// jest-expo has only an empty stand-in for the native module.
jest.mock("expo-crypto", () => ({ randomUUID: () => require("node:crypto").randomUUID() }));
// Nothing on Train opens the builder yet.
jest.mock("../src/screens/Train", () => ({ Train: MockTrain }));
let mockParams: { routineId: string } | undefined;
function MockTrain() {
  const navigation = useNavigation<any>();
  return <Text onPress={() => navigation.navigate("Builder", mockParams)}>Build</Text>;
}

const CHOSEN = ["barbell-bench-press", "dumbbell-bench-press", "barbell-curl"];
const nameOf = (id: string) => byId(id)!.name;
const settle = () => act(() => new Promise((done) => setTimeout(done, 50)));
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await settle();
};
const mark = (id: string) => screen.getByRole("checkbox", { name: new RegExp(`^${nameOf(id)}, `) });
const search = async (text: string) => {
  fireEvent.changeText(screen.getByLabelText("Search exercises"), text);
  await settle();
};

test("a routine is built from the exercises, and is there after a restart", async () => {
  const folder = mkdtempSync(join(tmpdir(), "build-"));
  let stop = () => {};
  /** The app from its start, on the same file. */
  const start = async () => {
    stop();
    const db = await createFileTestDb(join(folder, "store.db"));
    const store = await openStore(db);
    await store.write([{ kind: "setting", id: "started", value: true }]);
    jest.mocked(openFile).mockResolvedValue(store);
    const drawn = render(<App />);
    stop = () => {
      drawn.unmount();
      db.close();
    };
    fireEvent.press(await screen.findByText("Build"));
    await settle();
    return store;
  };

  try {
    const store = await start();
    fireEvent.changeText(screen.getByLabelText("Routine name"), "Push");
    await press("Add exercises");
    expect(screen.getByRole("header", { name: "Add exercises" })).toBeTruthy();
    for (const id of CHOSEN) {
      await search(nameOf(id));
      fireEvent.press(mark(id));
    }
    await press(`How to do ${nameOf(CHOSEN[2]!)}`);
    expect(screen.getByRole("header", { name: nameOf(CHOSEN[2]!) })).toBeTruthy();
    await press("Back");
    expect(mark(CHOSEN[2]!)).toBeChecked();
    await press("Add 3 exercises");
    expect(screen.getByRole("header", { name: "New routine" })).toBeTruthy();

    await press(new RegExp(`^${nameOf(CHOSEN[0]!)}, `));
    fireEvent.press(screen.getByRole("adjustable", { name: /^Sets, / }));
    fireEvent.changeText(screen.getByLabelText("Sets"), "5");
    await press("Save");
    expect(await screen.findByText("Saved.")).toBeTruthy();
    const [saved] = await store.list<Extract<Routine, { sport: "lift" }>>("routine");
    expect(saved!.exercises.map(({ catalogId, sets }) => [catalogId, sets])).toEqual([
      [CHOSEN[0], 5],
      [CHOSEN[1], 3],
      [CHOSEN[2], 3],
    ]);

    mockParams = { routineId: saved!.id };
    await start();
    expect(screen.getByRole("header", { name: "Edit routine" })).toBeTruthy();
    expect(screen.getByLabelText("Routine name").props.value).toBe("Push");
    expect(screen.getAllByTestId("name").map(({ props }) => props.children)).toEqual(
      CHOSEN.map(nameOf),
    );
    expect(screen.getByText(/^5 × /)).toBeTruthy();
  } finally {
    stop();
    rmSync(folder, { recursive: true });
  }
});
