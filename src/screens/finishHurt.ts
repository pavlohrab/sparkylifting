/** What hurt, as the person says it at Finish. */
import type { Body, InjuryArea } from "../core/body";
import { momentOf, musclesOf } from "../core/body";
import type { FinishAnswers } from "../core/workoutTypes";
import type { Running } from "../services/workoutTypes";

/** The key of what hurt and is no exercise. */
export const OTHER = "";

export type Answer = {
  no: boolean;
  /** What was tapped here, by key, with its place once it is chosen. */
  chosen: Record<string, InjuryArea | null>;
};

export const NO_ANSWER: Answer = { no: false, chosen: {} };

export function tapExercise({ chosen }: Answer, key: string): Answer {
  const { [key]: old, ...rest } = chosen;
  return { no: false, chosen: old === undefined ? { ...chosen, [key]: null } : rest };
}

/** What was said in the workout stands, and every chosen one needs its place. */
export function hurtOf({ hurt }: Running, { no, chosen }: Answer): FinishAnswers["hurt"] {
  const all = [
    ...hurt.map(({ key, area }) => ({ key, area })),
    ...Object.entries(chosen).flatMap(([key, area]) =>
      area ? [{ key: key === OTHER ? null : key, area }] : [],
    ),
  ];
  if (all.length > 0) return all;
  return no ? "no" : null;
}

export const isWhole = ({ chosen }: Answer): boolean => Object.values(chosen).every(Boolean);

/** The body with what is chosen here, as it will be after the finish. */
export function withChosen(body: Body, { chosen }: Answer): Body {
  const from = momentOf(new Date());
  const marks = Object.values(chosen).flatMap((area) =>
    area
      ? musclesOf(area).map((muscle) => ({
          ...{ id: `${area} ${muscle}`, muscle, kind: "hurt" as const, from, to: null },
        }))
      : [],
  );
  return { ...body, marks: [...body.marks, ...marks] };
}
