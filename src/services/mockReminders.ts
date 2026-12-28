import type { BodyServices } from "./bodyTypes";
import type { HistoryServices } from "./historyTypes";
import { liveReminders } from "./liveReminders";
import { mockBody } from "./mockBody";
import { mockHistory } from "./mockHistory";
import type { ReminderServices } from "./remindersTypes";
import { mockStore } from "./store/mockStore";

/** The live one without a file. */
export function mockReminders(
  history: HistoryServices = mockHistory(),
  body: BodyServices = mockBody(),
): ReminderServices {
  return liveReminders(mockStore(), history, body);
}
