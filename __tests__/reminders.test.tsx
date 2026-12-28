import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { Text } from "react-native";
import type { Muscle } from "../src/catalog/types";
import { dayBefore, momentOf } from "../src/core/body";
import type { RoutineExercise } from "../src/core/routineTypes";
import { Progress } from "../src/screens/Progress";
import { Settings } from "../src/screens/Settings";
import { Train } from "../src/screens/Train";
import type { HistoryServices, RecentSets } from "../src/services/historyTypes";
import { liveReminders } from "../src/services/liveReminders";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockHistory } from "../src/services/mockHistory";
import { mockPlan } from "../src/services/mockPlan";
import { mockReminders } from "../src/services/mockReminders";
import { TRACKED } from "../src/services/remindersTypes";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const ID = "missed-muscles";
const plan = jest.mocked(Notifications.scheduleNotificationAsync);
const cancel = jest.mocked(Notifications.cancelScheduledNotificationAsync);
const permission = jest.mocked(Notifications.getPermissionsAsync);
const ask = jest.mocked(Notifications.requestPermissionsAsync);
type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;
const answer = (granted: boolean) => ({ granted, canAskAgain: true }) as Permission;

beforeEach(() => {
  jest.clearAllMocks();
  permission.mockResolvedValue(answer(true));
  ask.mockResolvedValue(answer(true));
});
afterEach(() => jest.useRealTimers());

const today = momentOf(new Date()).day;
const did = (muscle: Muscle, sets: number, date: string): RecentSets => ({
  key: muscle,
  muscles: { main: [muscle], helping: [] },
  date,
  sets,
});
/** Every tracked muscle got ten sets, but those of `few`. */
const week = (day: string, few: Partial<Record<Muscle, number>>) =>
  TRACKED.map((muscle) => did(muscle, few[muscle] ?? 10, dayBefore(day, 2))).filter(
    ({ sets }) => sets > 0,
  );
const FEW = { "side-delts": 0, calves: 1, abs: 2, biceps: 3 };

const exercise = (name: string, muscle: Muscle): RoutineExercise => ({
  catalogId: null,
  ownId: name,
  name,
  muscles: { main: [muscle], helping: [] },
  sets: 3,
  restSeconds: 90,
  timed: false,
  repsMin: 8,
  repsMax: 12,
  stepKg: 2.5,
  supersetGroup: null,
  program: null,
});

async function drawTrain() {
  const store = mockStore();
  const routines = liveRoutines(store);
  for (const [name, muscle] of [
    ["Leg day", "quads"],
    ["Push day", "front-delts"],
  ] as const) {
    await routines.save({
      id: name,
      name,
      folder: null,
      sport: "lift",
      exercises: [exercise(`${name} lift`, muscle)],
    });
  }
  const reminders = mockReminders(mockHistory(week(today, FEW)));
  const others = { Builder: () => <Text>Builder is open</Text> };
  drawScreen(Train, others, { routines, plan: mockPlan({}, store), reminders });
  await moment();
}
const press = async (name: string | RegExp, role: "button" | "switch" = "button") => {
  fireEvent.press(screen.getByRole(role, { name }));
  await moment();
};
const HEADING = "Side delts, calves and abs need more sets";

test("Train names the three muscles with the fewest sets and opens the routine of that region", async () => {
  await drawTrain();
  expect(screen.getByRole("header", { name: HEADING })).toBeTruthy();
  // Nothing trains the side delts themselves, and Push day trains the shoulders
  await press("Open Push day");
  expect(screen.getByText("Builder is open")).toBeTruthy();
});

test("Not this week takes the card away", async () => {
  await drawTrain();
  await press("Not this week");
  expect(screen.queryByRole("header", { name: HEADING })).toBeNull();
  expect(screen.queryByRole("button", { name: "Not this week" })).toBeNull();
});

const SWITCH = "Remind me about missed muscles";

test("the notification is off until the switch in Settings turns it on", async () => {
  const reminders = mockReminders(mockHistory(week(today, FEW)));
  await reminders.due(today);
  expect(plan).not.toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
  drawScreen(Settings, {}, { reminders });
  await moment();
  expect(screen.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  permission.mockResolvedValueOnce(answer(false));
  ask.mockResolvedValueOnce(answer(false));
  await press(SWITCH, "switch");
  expect(screen.getByRole("switch", { name: SWITCH })).not.toBeChecked();
  expect(screen.getByText("Allow notifications in your phone’s settings.")).toBeTruthy();
  expect(plan).not.toHaveBeenCalled();
  await press(SWITCH, "switch");
  expect(screen.getByRole("switch", { name: SWITCH })).toBeChecked();
  expect(plan).toHaveBeenLastCalledWith(
    expect.objectContaining({ identifier: ID, content: { title: HEADING } }),
  );
  await press(SWITCH, "switch");
  expect(cancel).toHaveBeenLastCalledWith(ID);
});

const at = (day: number, hour: number) => new Date(2026, 11, day, hour);
/** When the newest notification was planned to come. */
const comes = () =>
  (plan.mock.lastCall![0].trigger as Notifications.DateTriggerInput).date as number;

test("the switch is off on a phone that doesn't allow notifications, also after a copy", async () => {
  const store = mockStore();
  await liveReminders(store, mockHistory([]), mockBody()).setNotification(true);
  // A new phone has the row of the copy and not the permission
  permission.mockResolvedValue(answer(false));
  const reminders = liveReminders(store, mockHistory([]), mockBody());
  expect((await reminders.read()).notification).toBe(false);
  permission.mockResolvedValue(answer(true));
  expect((await reminders.read()).notification).toBe(true);
});

test("the notification comes at most once a week", async () => {
  jest.useFakeTimers({ now: at(1, 18) });
  const reminders = mockReminders(mockHistory(week("2026-12-01", FEW)));
  await reminders.setNotification(true);
  expect(comes()).toBe(at(2, 10).getTime());
  // Opening the app again doesn't put it off
  jest.setSystemTime(at(2, 8));
  await reminders.due("2026-12-02");
  expect(comes()).toBe(at(2, 10).getTime());
  // It came, so the next one waits a week
  jest.setSystemTime(at(3, 12));
  await reminders.due("2026-12-03");
  expect(comes()).toBe(at(9, 10).getTime());
});

test("the notification is cancelled when its muscles are trained or hurt", async () => {
  let sets = week(today, { calves: 1 });
  const history: HistoryServices = { ...mockHistory([]), recentSets: async () => sets };
  const body = mockBody();
  const reminders = mockReminders(history, body);
  await reminders.setNotification(true);
  expect(plan).toHaveBeenCalledTimes(1);

  sets = [...sets, did("calves", 3, today)];
  jest.clearAllMocks();
  await reminders.due(today);
  expect(cancel).toHaveBeenCalledWith(ID);
  // The next one is for a later week, and not about the calves
  expect(plan.mock.lastCall![0].content.title).not.toMatch(/calves/i);

  sets = week(today, { calves: 1 });
  jest.clearAllMocks();
  await reminders.due(today);
  expect(plan.mock.lastCall![0].content.title).toBe("Calves need more sets");
  await body.mark(["calves"], "hurt", momentOf(new Date()));
  jest.clearAllMocks();
  await reminders.due(today);
  expect(cancel).toHaveBeenCalledWith(ID);
  expect(plan.mock.lastCall![0].content.title).not.toMatch(/calves/i);
});

test("a reminder comes also when the app stays closed until a muscle is due", async () => {
  jest.useFakeTimers({ now: at(1, 18) });
  const reminders = mockReminders(mockHistory(week("2026-12-01", {})));
  await reminders.setNotification(true);
  expect(plan).toHaveBeenCalledTimes(1);
  // The sets of 29 November count until 6 December
  expect(comes()).toBe(at(7, 10).getTime());
});

test("a shown reminder goes away after training, also while other muscles are due", async () => {
  let sets = week(today, { calves: 1, abs: 2 });
  const reminders = mockReminders({ ...mockHistory([]), recentSets: async () => sets });
  await reminders.setNotification(true);
  sets = [...sets, did("calves", 3, today)];
  jest.clearAllMocks();
  await reminders.due(today);
  expect(jest.mocked(Notifications.dismissNotificationAsync)).toHaveBeenCalledWith(ID);
});

test("one tap changes the weekly goal on Progress", async () => {
  const history = mockHistory([did("chest", 6, today)]);
  const reminders = mockReminders(history);
  drawScreen(Progress, {}, { history, reminders });
  await moment();
  expect(screen.getByLabelText("Chest, 6 of 10 sets")).toBeTruthy();
  const more = screen.getByRole("button", { name: /more.*goal/i });
  expect(more).toHaveStyle({ minHeight: 48 });
  await act(async () => void fireEvent.press(more));
  await moment();
  expect(screen.getByLabelText("Chest, 6 of 11 sets")).toBeTruthy();
});
