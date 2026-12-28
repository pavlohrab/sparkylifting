import { useNavigation } from "@react-navigation/native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { App } from "../src/App";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/screens/Train", () => ({ Train: mockTrain }));
function mockTrain() {
  const navigation = useNavigation<any>();
  const open = () => navigation.navigate("ChooseExercise", { returnTo: "Builder" });
  return <Text onPress={open}>Open</Text>;
}

test("the app has the route to choose exercises", async () => {
  const store = await openStore(createRawTestDb());
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  fireEvent.press(await screen.findByText("Open"));
  expect(await screen.findByRole("header", { name: "Add exercises" })).toBeTruthy();
});
