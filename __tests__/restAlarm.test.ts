import * as Notifications from "expo-notifications";
import { LINKING } from "../src/navigation";
import { restAlarm } from "../src/services/restAlarm";

const NOW = Date.parse("2026-12-27T10:00:00.000Z");
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

const cancel = jest.mocked(Notifications.cancelScheduledNotificationAsync);
const plan = jest.mocked(Notifications.scheduleNotificationAsync);
const ask = jest.mocked(Notifications.requestPermissionsAsync);
const permission = jest.mocked(Notifications.getPermissionsAsync);
const dismiss = jest.mocked(Notifications.dismissNotificationAsync);
const exact = jest.mocked(Notifications.getExactAlarmPermissionsAsync);
const openExact = jest.mocked(Notifications.requestExactAlarmPermissionsAsync);
const channel = jest.mocked(Notifications.setNotificationChannelAsync);

type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;
const answer = (granted: boolean, canAskAgain = true) => ({ granted, canAskAgain }) as Permission;

/** The planned notification, as Android keeps it: one for each identifier. */
let planned: Map<string, Notifications.NotificationRequestInput>;
let warn: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  planned = new Map();
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  permission.mockResolvedValue(answer(true));
  ask.mockResolvedValue(answer(true));
  channel.mockResolvedValue(null);
  cancel.mockImplementation(async (id) => void planned.delete(id));
  plan.mockImplementation(async (request) => {
    planned.set(request.identifier!, request);
    return request.identifier!;
  });
});

afterEach(() => {
  warn.mockRestore();
  jest.useRealTimers();
});

test("the notification comes at the end of the rest and opens the workout", async () => {
  await restAlarm().set(at(120));
  expect([...planned.values()]).toEqual([
    {
      identifier: "rest",
      content: { title: "Rest is over", data: { url: "sparkylifting://workout" } },
      trigger: { type: "date", date: NOW + 120_000, channelId: "rest" },
    },
  ]);
  expect(channel).toHaveBeenCalledWith("rest", {
    name: "Rest timer",
    importance: 4,
    enableVibrate: true,
  });
  expect(LINKING.prefixes).toEqual(["sparkylifting://"]);
  expect(LINKING.config?.screens.Workout).toBe("workout");
});

test("a second one cancels the first, also after the app was stopped", async () => {
  await restAlarm().set(at(120));
  cancel.mockClear();
  await restAlarm().set(at(200));
  expect(cancel).toHaveBeenCalledWith("rest");
  expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(plan.mock.invocationCallOrder[1]!);
  expect([...planned.values()].map(({ trigger }) => trigger)).toEqual([
    expect.objectContaining({ date: NOW + 200_000 }),
  ]);
});

test("a new rest takes away the notification of the one before, which is still shown", async () => {
  await restAlarm().set(at(120));
  expect(dismiss).toHaveBeenCalledWith("rest");
  expect(dismiss.mock.invocationCallOrder[0]).toBeLessThan(plan.mock.invocationCallOrder[0]!);
});

test("null only cancels", async () => {
  const alarm = restAlarm();
  await alarm.set(at(120));
  jest.clearAllMocks();
  await alarm.set(null);
  expect(cancel).toHaveBeenCalledWith("rest");
  expect(planned.size).toBe(0);
  [plan, ask, permission, channel, dismiss].forEach((call) => expect(call).not.toHaveBeenCalled());
});

test("a time in the past plans nothing and cancels the one before", async () => {
  const alarm = restAlarm();
  await alarm.set(at(120));
  await alarm.set(at(-1));
  await alarm.set(at(0));
  expect(plan).toHaveBeenCalledTimes(1);
  expect(planned.size).toBe(0);
});

test("only the first one asks for the permission", async () => {
  permission.mockResolvedValue(answer(false));
  const alarm = restAlarm();
  await alarm.set(at(120));
  await alarm.set(at(200));
  expect(ask).toHaveBeenCalledTimes(1);
});

test("nobody is asked who has given the permission, or who can't be asked again", async () => {
  await restAlarm().set(at(120));
  permission.mockResolvedValue(answer(false, false));
  await restAlarm().set(at(120));
  expect(ask).not.toHaveBeenCalled();
});

test("a refused permission plans nothing, doesn't throw and goes to the log", async () => {
  permission.mockResolvedValue(answer(false));
  ask.mockResolvedValue(answer(false));
  await expect(restAlarm().set(at(120))).resolves.toBeUndefined();
  expect(plan).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledTimes(1);
});

test.each([
  ["cancel", cancel],
  ["dismiss", dismiss],
  ["channel", channel],
  ["permission", permission],
  ["plan", plan],
])("a %s that fails goes to the log, and the next one works", async (_name, call) => {
  (call as jest.Mock).mockRejectedValueOnce(new Error("made up"));
  const alarm = restAlarm();
  await expect(alarm.set(at(120))).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("made up"));
  await alarm.set(at(200));
  expect([...planned.values()].map(({ trigger }) => trigger)).toEqual([
    expect.objectContaining({ date: NOW + 200_000 }),
  ]);
});

test("a rest that is stopped while the person is asked gets no notification", async () => {
  permission.mockResolvedValue(answer(false));
  let allow = () => {};
  ask.mockReturnValue(new Promise((done) => (allow = () => done(answer(true)))));
  const alarm = restAlarm();
  const first = alarm.set(at(120));
  await jest.advanceTimersByTimeAsync(0);
  expect(ask).toHaveBeenCalled();
  const second = alarm.set(null);
  allow();
  await Promise.all([first, second]);
  expect(plan).not.toHaveBeenCalled();
});

test("a rest that ends while the person is asked gets no notification", async () => {
  permission.mockResolvedValue(answer(false));
  ask.mockImplementation(async () => {
    jest.setSystemTime(NOW + 121_000);
    return answer(true);
  });
  await restAlarm().set(at(120));
  expect(plan).not.toHaveBeenCalled();
});

describe("exact alarms", () => {
  test("Android says whether the notification comes on the second", async () => {
    exact.mockResolvedValueOnce(answer(false));
    expect(await restAlarm().exact()).toBe(false);
    exact.mockResolvedValueOnce(answer(true));
    expect(await restAlarm().exact()).toBe(true);
    expect(openExact).not.toHaveBeenCalled();
  });

  test("the page in the settings of Android opens", async () => {
    await restAlarm().openExactSettings();
    expect(openExact).toHaveBeenCalledTimes(1);
  });

  test("when Android fails, nothing throws", async () => {
    exact.mockRejectedValueOnce(new Error("made up"));
    openExact.mockRejectedValueOnce(new Error("made up"));
    expect(await restAlarm().exact()).toBe(true);
    await expect(restAlarm().openExactSettings()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test("without the permission a notification is planned all the same", async () => {
    exact.mockResolvedValue(answer(false));
    await restAlarm().set(at(120));
    expect(planned.size).toBe(1);
    expect(openExact).not.toHaveBeenCalled();
  });
});
