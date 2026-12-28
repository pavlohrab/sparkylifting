import data from "../catalog/plans.json";
import type { PlanDraft } from "../core/planFile";
import type { ProgramLift, Routine } from "../core/routineTypes";
import type { Plan, TodayChoice } from "../core/week";

export type ReadyPlan = {
  id: string;
  /** Also the name of the folder of its routines, with " 2" when there is one with this name. */
  name: string;
  place: "gym" | "home";
  /** `trained` is for someone who has lifted for a while. */
  level: "beginner" | "trained";
  /** One sentence, or empty. */
  note: string;
  mode: Plan["mode"];
  daysPerWeek: number;
  routines: {
    name: string;
    /** `id` is from the catalog. `repsMin` and `repsMax` are seconds when it is timed. */
    exercises: {
      id: string;
      sets: number;
      repsMin: number;
      repsMax: number;
      program: ProgramLift | null;
    }[];
  }[];
};

export const READY_PLANS = data as readonly ReadyPlan[];

export interface PlanServices {
  /** The one plan. */
  read(): Promise<Plan | null>;
  /** On fixed days it gives a day to a routine without one. */
  write(plan: Plan): Promise<void>;
  /**
   * Adds the routines and starts the plan today, without a choice for today. An undo keeps a
   * routine that was edited later, and a newer plan with its routines. It is `false` when the old
   * plan didn't come back, so that the screen can say so.
   */
  use(
    ready: ReadyPlan,
    today: string,
    /**
     * By catalog id, for each program lift that asks for it. They start in the same write as the
     * plan, and it throws when one is missing. Without this argument no program starts.
     */
    bestFiveKg?: Record<string, number>,
  ): Promise<{ undo(): Promise<boolean> }>;
  /**
   * The same with the routines and the plan of a file, in a folder with the name of the plan.
   * Without a plan, the one from before stays. A second call with the same routines adds no more.
   */
  bringIn(
    routines: Routine[],
    draft: PlanDraft | null,
    today: string,
  ): Promise<{ undo(): Promise<boolean> }>;
  /** `null` when it is for another day. */
  choice(today: string): Promise<TodayChoice | null>;
  /** `null` clears the choice. */
  chooseToday(choice: TodayChoice | null): Promise<{ undo(): Promise<void> }>;
  /** The routine and the day of each finished workout from `since` on. */
  done(since: string): Promise<{ routineId: string | null; date: string }[]>;
  /**
   * Calls it after every write here, an Undo too, until the function that it returns is called.
   * The routines of a plan don't call `RoutineServices.onChange`.
   */
  onChange(listener: () => void): () => void;
}
