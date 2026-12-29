/** In a running workout a message takes room of its own and lies over no button. */
import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet, Text, View } from "react-native";
import { Sheet } from "../src/ui/Sheet";
import { ToastSlot, useToast } from "../src/ui/Toast";
import { useState } from "react";
import { Button } from "../src/ui/Button";
import { Screen } from "../src/ui/Screen";
import { drawScreen, moment } from "./helpers/drawScreen";

const undo = jest.fn();

function Running() {
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Text onPress={() => show("Swapped.", { undo })}>Swap</Text>
      <Text onPress={() => setOpen(true)}>Open</Text>
      <ToastSlot />
      <Sheet title="Menu" open={open} onClose={() => setOpen(false)}>
        <Text>Row</Text>
      </Sheet>
    </View>
  );
}

const place = () => StyleSheet.flatten(screen.getByTestId("toast").props.style).position;

test("the message stands in its own room, and over an open sheet as before", async () => {
  drawScreen(Running);
  await moment();
  fireEvent.press(screen.getByText("Swap"));
  await moment();
  expect(screen.getAllByTestId("toast")).toHaveLength(1);
  expect(place()).not.toBe("absolute");
  fireEvent.press(screen.getByText("Open"));
  await moment();
  expect(screen.getAllByTestId("toast", { includeHiddenElements: true })).toHaveLength(1);
  expect(place()).toBe("absolute");
  fireEvent.press(screen.getByRole("button", { name: "Undo" }));
  expect(undo).toHaveBeenCalled();
});

function Ordinary() {
  const { show } = useToast();
  return (
    <Screen>
      <Text onPress={() => show("Plan stopped.", { undo })}>Stop</Text>
      <Button kind="main" label="Use this plan" onPress={() => {}} />
    </Screen>
  );
}

test("on every screen the message takes room of its own, so it covers no button", async () => {
  drawScreen(Ordinary);
  await moment();
  fireEvent.press(screen.getByText("Stop"));
  await moment();
  expect(screen.getAllByTestId("toast")).toHaveLength(1);
  expect(place()).not.toBe("absolute");
});
