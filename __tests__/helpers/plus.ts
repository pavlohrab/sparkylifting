import { act, fireEvent, screen } from "@testing-library/react-native";
import { moment } from "./drawScreen";

/** In large text the tabs are chips. */
export async function sportTab(name: "Lifting" | "Pool" | "Cardio") {
  await fireEvent.press(
    screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }),
  );
  await act(moment);
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
  await act(moment);
}

/** The plus on Train, one of its tabs, and one of its three rows. */
export async function plus(
  tab: "Lifting" | "Pool" | "Cardio",
  row: "Start an empty workout" | "New empty routine" | "Ready-made routines",
) {
  await press("Start or add");
  await sportTab(tab);
  await press(row);
}

/** A workout of the whole body for today, which also asks about a running one. */
export async function startMuscles() {
  await plus("Lifting", "Ready-made routines");
  await press("Choose muscles and time");
  await press("Whole body");
  await press("Start");
}
