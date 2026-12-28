import { Stat } from "../ui/Stat";
import { useSecondsSince } from "./useRunning";
import { clock } from "./words";

/** On its own, so that a new second doesn't redraw the list. */
export function Time({ startedAt }: { startedAt: string }) {
  return <Stat name="Time" value={clock(useSecondsSince(startedAt))} />;
}
