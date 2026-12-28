/** What hurt, as the person says it at Finish. */
import type { Body } from "../core/body";
import { momentOf, musclesOf } from "../core/body";
import type { FinishAnswers } from "../core/workoutTypes";
import { chosenHurt } from "../services/finishRecord";
import type { Running, SaidAtFinish } from "../services/workoutTypes";

export { OTHER } from "../services/finishRecord";

export type Answer = SaidAtFinish["answer"];

export function tapExercise({ chosen }: Answer, key: string): Answer {
  const { [key]: old, ...rest } = chosen;
  // A pain stays also when nobody says its place. "other" marks no muscle.
  return { no: false, chosen: old === undefined ? { ...chosen, [key]: "other" } : rest };
}

/** What was said in the workout stands. */
export function hurtOf({ hurt }: Running, { no, chosen }: Answer): FinishAnswers["hurt"] {
  const all = [...hurt.map(({ key, area }) => ({ key, area })), ...chosenHurt(chosen)];
  if (all.length > 0) return all;
  return no ? "no" : null;
}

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
