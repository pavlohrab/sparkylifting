import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { type Body, momentOf } from "../core/body";
import { addLog } from "../log";
import { useServices } from "../services/types";

/**
 * The body, read each time that the screen comes to the front or `isOpen` turns true. `null` until
 * it is read, and nothing should be suggested then.
 */
export function useBody(isOpen = true): Body | null {
  const { body } = useServices();
  const [read, setRead] = useState<Body | null>(null);
  const readNow = useCallback(() => {
    if (!isOpen) return;
    let gone = false;
    body.read(momentOf(new Date()).day).then(
      (now) => {
        // The same body draws nothing again
        if (!gone) setRead((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now));
      },
      (error: unknown) => addLog(`[Lifting] Could not read the body: ${error}`, "ERROR"),
    );
    return () => {
      gone = true;
    };
  }, [body, isOpen]);
  useFocusEffect(readNow);
  return read;
}
