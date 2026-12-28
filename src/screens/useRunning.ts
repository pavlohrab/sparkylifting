import { useSyncExternalStore } from "react";
import { useServices } from "../services/types";

/** The running workout, drawn again at every change of it. */
export function useRunning() {
  const { workout } = useServices();
  return useSyncExternalStore(workout.onChange, workout.running);
}

const everySecond = (tell: () => void) => {
  const timer = setInterval(tell, 1000);
  return () => clearInterval(timer);
};
const thisSecond = () => Math.floor(Date.now() / 1000);

/** Whole seconds since `startedAt`, counted up once a second. */
export function useSecondsSince(startedAt: string | undefined): number {
  const now = useSyncExternalStore(everySecond, thisSecond);
  return startedAt ? Math.max(0, now - Math.floor(Date.parse(startedAt) / 1000)) : 0;
}
