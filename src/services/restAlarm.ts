/**
 * The notification at the end of a rest. A workout goes on without it, so nothing in here throws.
 */
import * as Notifications from "expo-notifications";
import { AndroidImportance, SchedulableTriggerInputTypes } from "expo-notifications";
import { NativeModules } from "react-native";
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

const warn = (what: string, error: unknown) => addLog(`${what}: ${String(error)}`, "WARNING");

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/services/ExactAlarmBridge.ts
// Copyright and license: see LICENSE. Changes: Android only, and the module is read at each call.
type ExactAlarmModule = {
  canScheduleExactAlarms(): Promise<boolean>;
  openExactAlarmSettings(): Promise<void>;
};
const exactAlarm = () => NativeModules.ExactAlarm as ExactAlarmModule | undefined;

export function restAlarm(): RestAlarm {
  let hasAsked = false;
  let newest = 0;
  /** The calls run one after another, or an older one could plan after a newer one cancelled. */
  let before = Promise.resolve();

  async function isAllowed(): Promise<boolean> {
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (granted || hasAsked || !canAskAgain) return granted;
    hasAsked = true;
    return (await Notifications.requestPermissionsAsync()).granted;
  }

  async function replace(endsAt: string | null, isNewest: () => boolean): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(REST);
    if (endsAt === null) return;
    const date = Date.parse(endsAt);
    const isDue = () => isNewest() && date > Date.now();
    if (!isDue()) return;
    // Android 13 asks for the permission only when there is a channel.
    await Notifications.setNotificationChannelAsync(REST, {
      name: "Rest timer",
      importance: AndroidImportance.HIGH,
    });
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
        // Without an answer we have nothing to ask the person for.
        return (await exactAlarm()?.canScheduleExactAlarms()) ?? true;
      } catch (error) {
        warn("Android didn't say whether alarms are exact", error);
        return true;
      }
    },
    async openExactSettings() {
      try {
        await exactAlarm()?.openExactAlarmSettings();
      } catch (error) {
        warn("The settings for alarms didn't open", error);
      }
    },
  };
}
