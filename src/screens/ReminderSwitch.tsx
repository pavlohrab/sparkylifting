/** The switch in Settings for the notification about missed muscles. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { SwitchRow } from "../ui/SwitchRow";
import { useToast } from "../ui/Toast";

const LABEL = "Remind me about missed muscles";

export function ReminderSwitch() {
  const { reminders } = useServices();
  const { show } = useToast();
  const [on, setOn] = useState(false);

  useFocusEffect(
    useCallback(() => {
      reminders.read().then(
        ({ notification }) => setOn(notification),
        (error: unknown) => addLog(`[Lifting] Could not read the reminder: ${error}`, "ERROR"),
      );
    }, [reminders]),
  );

  const flip = async () => {
    try {
      const now = await reminders.setNotification(!on);
      setOn(now);
      if (!on && !now) show("Allow notifications in your phone’s settings.");
    } catch (error) {
      addLog(`[Lifting] Could not change the reminder: ${error}`, "ERROR");
      show("The reminder couldn’t be changed. Try again.");
    }
  };

  return (
    <SwitchRow
      label={LABEL}
      on={on}
      onPress={() => void flip()}
      note="We remind you when a muscle got fewer than 4 sets in the last 8 days."
    />
  );
}
