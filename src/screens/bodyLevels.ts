/** The colors of a body for today, one set for each half. */
import { MUSCLES } from "../catalog/types";
import type { Body, Side } from "../core/body";
import { stateOf } from "../core/bodyState";
import type { BodyLevels, SidedLevels } from "../ui/BodyMap";

export function bodyLevels(body: Body, today: string): SidedLevels {
  const half = (side: Side): BodyLevels => {
    // A mark has no side, and an injury without one counts for both
    const here = (entry: object) => !("side" in entry) || entry.side !== other(side);
    const own = { ...body, injuries: body.injuries.filter(here), over: body.over.filter(here) };
    return Object.fromEntries(
      MUSCLES.flatMap((muscle) => {
        const state = stateOf(muscle, own, today);
        return state ? [[muscle, state]] : [];
      }),
    );
  };
  return { left: half("left"), right: half("right") };
}

const other = (side: Side): Side => (side === "left" ? "right" : "left");
