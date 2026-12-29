/** In a running workout a message takes room of its own and lies over no button. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import { Sheet } from "../src/ui/Sheet";
import { ToastSlot, useToast } from "../src/ui/Toast";
import { useState } from "react";
import { Button } from "../src/ui/Button";
import { Page } from "../src/cardio/screens/parts";
import { FinishFoot } from "../src/screens/FinishFoot";
import { Foot, Screen } from "../src/ui/Screen";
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

const discard = { name: "Push", onDiscard: jest.fn() } as never;
const FEET = {
  Foot: [
    "Start",
    <Foot key="f">
      <Button kind="main" label="Start" onPress={() => {}} />
    </Foot>,
  ],
  Page: [
    "Start",
    <Page key="p" foot={<Button kind="main" label="Start" onPress={() => {}} />}>
      {null}
    </Page>,
  ],
  FinishFoot: ["Save workout", <FinishFoot key="s" onSave={() => {}} discard={discard} />],
} as const;

test.each(Object.keys(FEET) as (keyof typeof FEET)[])(
  "%s: the message comes above the buttons at the foot, which stay where they are",
  async (which) => {
    const [button, foot] = FEET[which];
    drawScreen(function Footed() {
      const { show } = useToast();
      return (
        <Screen>
          <Text onPress={() => show("Plan stopped.", { undo })}>Stop</Text>
          {foot}
        </Screen>
      );
    });
    await moment();
    fireEvent.press(screen.getByText("Stop"));
    await moment();
    expect(screen.getAllByTestId("toast")).toHaveLength(1);
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf("Plan stopped.")).toBeLessThan(drawn.indexOf(`"${button}"`));
  },
);

test("the message stands above the keyboard, also when it comes later than the keyboard", async () => {
  const listen = jest.spyOn(Keyboard, "addListener");
  drawScreen(Ordinary);
  await moment();
  const event = { endCoordinates: { height: 300 } } as never;
  act(() => listen.mock.calls.forEach(([name, tell]) => name === "keyboardDidShow" && tell(event)));
  listen.mockRestore();
  fireEvent.press(screen.getByText("Stop"));
  await moment();
  const room = screen.getByTestId("toast").parent!.parent!;
  const rooms = [room, room.parent!].map(
    (one) => StyleSheet.flatten(one.props.style)?.paddingBottom,
  );
  expect(Math.max(...rooms.map((each) => Number(each) || 0))).toBeGreaterThanOrEqual(300);
});
