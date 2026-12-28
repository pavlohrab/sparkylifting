import { useEffect, useState } from "react";
import { type Body, momentOf } from "../core/body";
import { addLog } from "../log";
import { useServices } from "../services/types";

/**
 * The body, read once for each time that `isOpen` turns true. `null` until it is read, and nothing
 * should be suggested then.
 */
export function useBody(isOpen = true): Body | null {
  const { body } = useServices();
  const [read, setRead] = useState<Body | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    let gone = false;
    body.read(momentOf(new Date()).day).then(
      (now) => {
        if (!gone) setRead(now);
      },
      (error: unknown) => addLog(`[Lifting] Could not read the body: ${error}`, "ERROR"),
    );
    return () => {
      gone = true;
    };
  }, [body, isOpen]);
  return read;
}
