/**
 * The notification at the end of a rest. A workout goes on without it, so nothing in here throws.
 */
import * as Notifications from "expo-notifications";
import { AndroidImportance, SchedulableTriggerInputTypes } from "expo-notifications";
import { addLog } from "../log";

export interface RestAlarm {
  /** One notification at that time, in place of the one before. `null` only cancels. */
  set(endsAt: string | null): Promise<void>;
  /** Whether Android lets it come on the second. Otherwise it comes a little later. */
  exact(): Promise<boolean>;
  /** The page in the settings of Android where the person allows that. */
  openExactSettings(): Promise<void>;
}

/** The same one in every run of the app, so there is never a second notification. */
const REST = "rest";

/** Android asks for the permission only when there is a channel. */
const channel = () =>
  Notifications.setNotificationChannelAsync(REST, {
    name: "Rest timer",
    importance: AndroidImportance.HIGH,
    // Android keeps what a channel had when it was made, so a later version can't add this.
    enableVibrate: true,
  });

const warn = (what: string, error: unknown) => addLog(`${what}: ${String(error)}`, "WARNING");

/** Asks once in each run of the app. */
function permission(): () => Promise<boolean> {
  let hasAsked = false;
  return async () => {
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (granted || hasAsked || !canAskAgain) return granted;
    hasAsked = true;
    return (await Notifications.requestPermissionsAsync()).granted;
  };
}

/** The signals of the parts have their own identifiers, or they would replace the rest one. */
const PART = "part-";
const askForParts = permission();
let parts = Promise.resolve();

export type PartSignal = { date: number; title: string };

async function replaceParts(signals: PartSignal[]): Promise<void> {
  for (const { identifier } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (identifier.startsWith(PART)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
  }
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    if (request.identifier.startsWith(PART)) {
      await Notifications.dismissNotificationAsync(request.identifier);
    }
  }
  if (!signals.length) return;
  await channel();
  if (!(await askForParts())) return;
  for (const [i, { date, title }] of signals.entries()) {
    if (date <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `${PART}${i}`,
      content: { title, data: { url: "sparkylifting://cardio" } },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date, channelId: REST },
    });
  }
}

/**
 * The new parts and the end of a cardio workout, planned ahead in place of the ones before, so that they come
 * with the screen off. On the channel of the rest timer, so the settings of Android count for both.
 */
export function partSignals(signals: PartSignal[]): Promise<void> {
  parts = parts
    .then(() => replaceParts(signals))
    .catch((error) => warn("The signals for the new parts failed", error));
  return parts;
}

export function restAlarm(): RestAlarm {
  const isAllowed = permission();
  let newest = 0;
  /** The calls run one after another, or an older one could plan after a newer one cancelled. */
  let before = Promise.resolve();

  async function replace(endsAt: string | null, isNewest: () => boolean): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(REST);
    if (endsAt === null) return;
    const date = Date.parse(endsAt);
    const isDue = () => isNewest() && date > Date.now();
    if (!isDue()) return;
    // One that is still shown is about the rest before. `null` leaves it, so that its sound can end.
    await Notifications.dismissNotificationAsync(REST).catch((error) =>
      warn("The old rest notification stayed", error),
    );
    await channel();
    if (!(await isAllowed())) {
      addLog("No rest notification: it is not allowed.", "WARNING");
      return;
    }
    // The person can take longer to answer than the rest takes.
    if (!isDue()) return;
    await Notifications.scheduleNotificationAsync({
      identifier: REST,
      content: { title: "Rest is over", data: { url: "sparkylifting://workout" } },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date, channelId: REST },
    });
  }

  return {
    set(endsAt) {
      const call = ++newest;
      before = before
        .then(() => replace(endsAt, () => call === newest))
        .catch((error) => warn("The rest notification failed", error));
      return before;
    },
    async exact() {
      try {
        return (await Notifications.getExactAlarmPermissionsAsync()).granted;
      } catch (error) {
        // Without an answer we have nothing to ask the person for.
        warn("Android didn't say whether alarms are exact", error);
        return true;
      }
    },
    async openExactSettings() {
      try {
        await Notifications.requestExactAlarmPermissionsAsync();
      } catch (error) {
        warn("The settings for alarms didn't open", error);
      }
    },
  };
}
