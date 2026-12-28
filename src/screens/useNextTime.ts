import { useEffect, useState } from "react";
import { momentOf } from "../core/body";
import type { TargetView } from "../core/targetTypes";
import type { FinishAnswers } from "../core/workoutTypes";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";

type Targets = Record<string, TargetView>;
const NONE: Targets = {};

/** If `finish` reads the same in both. What is said on its screen comes with the answers. */
const isSameWorkout = (a: Running, b: Running) =>
  a.session === b.session && a.hurt === b.hurt && a.day === b.day;

/**
 * What `finish` with these answers would give, by key. `answers` is `null` while they aren't whole.
 * The answer to an older question never shows, and no weight from before a pain does.
 */
export function useNextTime(running: Running | null, answers: FinishAnswers | null): Targets {
  const { workout } = useServices();
  const asked = answers && JSON.stringify(answers);
  const pain = answers && JSON.stringify(answers.hurt);
  const [got, setGot] = useState<{ running: Running; pain: string; targets: Targets }>();
  useEffect(() => {
    if (!running || !asked) return;
    let gone = false;
    const question = JSON.parse(asked) as FinishAnswers;
    void workout.preview(question, momentOf(new Date()).day).then((targets) => {
      if (!gone) setGot({ running, pain: JSON.stringify(question.hurt), targets });
    });
    return () => {
      gone = true;
    };
  }, [running, asked, workout]);
  const isForThis = !!got && !!running && isSameWorkout(got.running, running);
  return isForThis && got.pain === pain ? got.targets : NONE;
}
