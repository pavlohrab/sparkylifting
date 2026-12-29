import { act, fireEvent, screen } from "@testing-library/react-native";
import { moment } from "./drawScreen";

const isFake = () => "clock" in setTimeout;
/** `moment` never ends with fake timers. They go past a second quick tap instead. */
const settle = () => act(isFake() ? () => jest.advanceTimersByTimeAsync(600) : moment);

/** In large text the tabs are chips. */
export async function sportTab(name: "Lifting" | "Pool" | "Cardio") {
  await fireEvent.press(
    screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }),
  );
  await settle();
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
  await settle();
}

const now = Date.now;
let ahead = 0;
/** So much later that a tap is no longer a second quick one. */
export function later() {
  if (isFake()) return;
  ahead += 600;
  Date.now = () => now() + ahead;
}

export async function openPlus() {
  later();
  await press("Start or add");
  later();
}

/** The plus on Train, one of its tabs, and one of its three rows. */
export async function plus(
  tab: "Lifting" | "Pool" | "Cardio",
  row: "Start an empty workout" | "New empty routine" | "Ready-made routines",
) {
  await openPlus();
  await sportTab(tab);
  await press(row);
  later();
}

/** A workout of the whole body for today, which also asks about a running one. */
export async function startMuscles() {
  await plus("Lifting", "Ready-made routines");
  await press("Choose muscles and time");
  await press("Whole body");
  await press("Start");
}
