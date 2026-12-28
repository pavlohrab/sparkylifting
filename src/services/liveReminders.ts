/**
 * The muscles that are due, and the notification about them. The phone plans it itself, so it is
 * brought up to date whenever the app looks at what is due.
 */
import * as Notifications from "expo-notifications";
import { AndroidImportance, SchedulableTriggerInputTypes } from "expo-notifications";
import type { Muscle } from "../catalog/types";
import { momentOf } from "../core/body";
import { dueMuscles } from "../core/due";
import { setsPerMuscle } from "../core/volume";
import { addLog } from "../log";
import type { BodyServices } from "./bodyTypes";
import type { HistoryServices } from "./historyTypes";
import { dueTitle, TRACKED } from "./remindersTypes";
import type { ReminderServices, ReminderSettings } from "./remindersTypes";
import type { LocalStore } from "./store/storeTypes";

/** `came`: when the last notification came. `comes`: when the planned one will. */
type Saved = ReminderSettings & {
  watched: Muscle[];
  snoozedUntil: string | null;
  came: number | null;
  comes: number | null;
};

const ROW = { kind: "setting", id: "reminders" } as const;
const START: Saved = {
  goal: 10,
  notification: false,
  watched: [...TRACKED],
  snoozedUntil: null,
  came: null,
  comes: null,
};

/** An identifier and a channel of its own, so it never replaces the one of the rest. */
const ID = "missed-muscles";
/** At least so many sets a week, or the goal when that is lower. */
const MIN_SETS = 4;
/** How far back we read. After this long without a workout we don't remind. */
const DAYS = 28;
const HOUR = 10;
const CHANNEL = { name: "Missed muscles", importance: AndroidImportance.DEFAULT };

/** 10:00 on the day that is `days` after the one of `time`. */
function morning(time: number, days: number): number {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days, HOUR).getTime();
}

const today = () => momentOf(new Date()).day;

export function liveReminders(
  store: LocalStore,
  history: HistoryServices,
  body: BodyServices,
): ReminderServices {
  /** The calls run one after another, or two would write over each other. */
  let before: Promise<unknown> = Promise.resolve();
  function inTurn<T>(what: () => Promise<T>): Promise<T> {
    const next = before.then(what);
    before = next.catch(() => {});
    return next;
  }

  const load = async (): Promise<Saved> => ({
    ...START,
    ...(await store.get<Partial<Saved>>(ROW.kind, ROW.id)),
  });

  async function dueNow(saved: Saved, day: string) {
    const [recent, state] = await Promise.all([history.recentSets(DAYS, day), body.read(day)]);
    const sets = recent.flatMap((item) =>
      Object.entries(setsPerMuscle([item]))
        .filter(([, count]) => count > 0)
        .map(([muscle, count]) => ({ muscle: muscle as Muscle, date: item.date, sets: count })),
    );
    return dueMuscles(sets, day, {
      minSets: Math.min(MIN_SETS, saved.goal),
      watched: saved.watched,
      // Nothing adds an exercise for a muscle yet
      planned: [],
      snoozedUntil: saved.snoozedUntil,
      body: state,
    }).slice(0, 3);
  }

  /** Plans, changes or cancels the notification. At most one comes in seven days. */
  async function notify(saved: Saved, muscles: Muscle[]): Promise<void> {
    const now = Date.now();
    if (saved.comes !== null && saved.comes <= now) {
      saved.came = saved.comes;
      saved.comes = null;
    }
    try {
      await Notifications.cancelScheduledNotificationAsync(ID);
      const isWanted = saved.notification && muscles.length > 0;
      if (!isWanted || !(await Notifications.getPermissionsAsync()).granted) {
        saved.comes = null;
        await Notifications.dismissNotificationAsync(ID);
        return;
      }
      const soonest = morning(now, 1);
      // A planned time stays, or opening the app every day would put it off forever
      saved.comes ??= saved.came === null ? soonest : Math.max(soonest, morning(saved.came, 7));
      await Notifications.setNotificationChannelAsync(ID, CHANNEL);
      await Notifications.scheduleNotificationAsync({
        identifier: ID,
        content: { title: dueTitle(muscles) },
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: saved.comes, channelId: ID },
      });
    } catch (error) {
      saved.comes = null;
      addLog(`The reminder failed: ${String(error)}`, "WARNING");
    }
  }

  /** Applies `change` and brings the notification up to date. Writes the row only when it changes. */
  async function update(change: Partial<Saved>, day: string) {
    const old = await load();
    const saved: Saved = { ...old, ...change };
    const due = await dueNow(saved, day);
    await notify(
      saved,
      due.map((each) => each.muscle),
    );
    if (JSON.stringify(saved) !== JSON.stringify(old)) {
      await store.write([{ ...ROW, value: saved }]);
    }
    return due;
  }

  async function allow(): Promise<boolean> {
    // Android 13 asks for the permission only when there is a channel
    await Notifications.setNotificationChannelAsync(ID, CHANNEL);
    if ((await Notifications.getPermissionsAsync()).granted) return true;
    return (await Notifications.requestPermissionsAsync()).granted;
  }

  return {
    due: (day) => inTurn(() => update({}, day)),
    snooze: (until) =>
      inTurn(async () => {
        await update({ snoozedUntil: until }, today());
      }),
    setNotification: (on) =>
      inTurn(async () => {
        const notification = on && (await allow());
        await update({ notification }, today());
        return notification;
      }),
    read: () =>
      inTurn(async () => {
        const { goal, notification } = await load();
        return { goal, notification };
      }),
    setGoal: (goal) =>
      inTurn(async () => {
        await update({ goal }, today());
      }),
  };
}
