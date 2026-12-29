/** A workout whose hills are gone says nothing about going up. */
import type { Session } from "../core";
import { STEP } from "../core/words";

/** The names of parts that only mean something on a hill. */
const ON_A_HILL: readonly string[] = [
  STEP.up,
  STEP.down,
  STEP.downALittle,
  STEP.downAndEasy,
  STEP.hillFirst,
  STEP.hillTop,
  STEP.runUphill,
  STEP.firstPartOfHill,
];

export function flatNames(s: Session): Session {
  if (!s.eased || s.steps.some((x) => x.inc)) return s;
  const steps = s.steps.map((x) =>
    ON_A_HILL.includes(x.name)
      ? { ...x, name: x.speed !== undefined && !x.run ? STEP.walk : STEP.easy }
      : x,
  );
  return { ...s, steps };
}
