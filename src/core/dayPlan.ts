/**
 * What a routine is like today with your body as it is: what is left out, what is lighter, and why.
 * Nothing here changes the routine or its targets.
 */
import { byId } from "../catalog/types";
import type { Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { musclesOf, partOf } from "./body";
import type { Body, InjuryArea } from "./body";
import { sidesOf } from "./bodyState";
import type { BodyState } from "./bodyState";
import { EMPTY_BAR_KG, lighterKg, nearEmptyBar } from "./loads";
import type { Routine, RoutineExercise } from "./routineTypes";
import type { Change, DayItem, Lift, TargetSet } from "./targetTypes";

/**
 * The light shoulder exercises that a physiotherapist gives. They stay with an injured shoulder,
 * and are left out when it hurts.
 */
export const CARE: readonly string[] = [
  "band-external-rotation",
  "band-internal-rotation",
  "cable-standing-shoulder-external-rotation",
  "cable-seated-shoulder-internal-rotation",
  "dumbbell-side-lying-external-rotation",
  "dumbbell-standing-external-rotation",
  "prone-y-t-w-raise",
  "scapular-push-up",
  "incline-scapular-push-up",
  "wall-slide",
];

/**
 * These load the back although the data doesn't say so: cleans, snatches, high pulls, windmills,
 * everything that throws a weight up with the legs, slams, throws, and jumps with a barbell.
 */
export const BACK_OUT: readonly string[] = [
  "barbell-clean-and-press",
  "barbell-hang-high-pull",
  "barbell-sumo-deadlift-high-pull",
  "kettlebell-hang-clean",
  "kettlebell-alternating-hang-clean",
  "kettlebell-bottoms-up-hang-clean",
  "kettlebell-single-arm-snatch",
  "kettlebell-double-snatch",
  "kettlebell-single-arm-clean-and-jerk",
  "kettlebell-single-arm-clean-and-press",
  "kettlebell-double-clean-and-jerk",
  "dumbbell-clean-and-press",
  "dumbbell-devil-press",
  "kettlebell-windmill",
  "kettlebell-double-windmill",
  "kettlebell-bent-press",
  "kettlebell-turkish-get-up",
  "barbell-push-jerk",
  "barbell-split-jerk",
  "barbell-squat-jerk",
  "kettlebell-double-jerk",
  "kettlebell-single-arm-jerk",
  "barbell-snatch-balance",
  "barbell-push-press",
  "dumbbell-push-press",
  "kettlebell-double-push-press",
  "kettlebell-single-arm-push-press",
  "barbell-thruster",
  "dumbbell-thruster",
  "kettlebell-thruster",
  "barbell-jefferson-squat",
  "trap-bar-jump",
  "medicine-ball-overhead-backward-throw",
  "medicine-ball-slam",
  "medicine-ball-single-arm-slam",
  "medicine-ball-rotational-slam",
  "sledgehammer-tire-slam",
  "barbell-jump-squat",
  "barbell-kneeling-jump-squat",
  "medicine-ball-squat-throw-to-wall",
  "medicine-ball-rotational-throw",
  "battle-rope-slam",
];

const SHOULDER = musclesOf("shoulder");
/** Traps that hurt count as the back too. An injured back is only the other two. */
const BACK: Muscle[] = ["lower-back", "upper-back", "traps"];

type Bad = { state: "injury" | "hurt"; muscle: Muscle };
/** `care`: a light shoulder exercise that stays. */
type Decision = Bad & { kind: "out" | "light"; care?: true };

const isInjured = (muscle: Muscle, body: Body): boolean =>
  body.injuries.some(({ area }) => musclesOf(area).includes(muscle));
const isHurting = (muscle: Muscle, body: Body): boolean =>
  body.marks.some((mark) => mark.kind === "hurt" && mark.muscle === muscle);

/** The first of the muscles that is injured, or else the first that hurts. */
function badOf(muscles: Muscle[], body: Body): Bad | null {
  const injured = muscles.find((muscle) => isInjured(muscle, body));
  if (injured) return { state: "injury", muscle: injured };
  const hurting = muscles.find((muscle) => isHurting(muscle, body));
  return hurting ? { state: "hurt", muscle: hurting } : null;
}

/** The rules, from strong to weak. The first one that fits decides. `null`: as planned. */
function decide({ catalogId, muscles }: Lift, body: Body): Decision | null {
  if (!muscles) return null;
  const { main, helping } = muscles;
  // An own exercise has no pattern and no equipment here, so only its muscles count
  const known = catalogId ? byId(catalogId) : undefined;
  const isCare = !!known && CARE.includes(known.id);
  const shoulder = badOf(SHOULDER, body);
  const back = badOf(BACK, body);
  const lowerBack: Bad | null = back && { ...back, muscle: "lower-back" };

  // 0. A light shoulder exercise is left out when the shoulder hurts. With only an injury it stays,
  // unless another main muscle is bad.
  if (isCare && shoulder) {
    const hurting = SHOULDER.find((muscle) => isHurting(muscle, body));
    if (hurting) return { kind: "out", state: "hurt", muscle: hurting };
    const other = badOf(
      main.filter((muscle) => !SHOULDER.includes(muscle)),
      body,
    );
    if (other) return { kind: "out", ...other };
    return { kind: "light", state: "injury", muscle: "rotator-cuff", care: true };
  }

  // 1. A main muscle
  const mainBad = badOf(main, body);
  if (mainBad) return { kind: "out", ...mainBad };

  // 2. Pressing over your head, and dips, with a bad shoulder
  if (shoulder && known?.pattern === "vertical-push") return { kind: "out", ...shoulder };

  // 3. Bending or throwing with a bad back
  const usesLowerBack = [...main, ...helping].includes("lower-back");
  const bendsBack =
    !!known && (BACK_OUT.includes(known.id) || (known.pattern === "hinge" && usesLowerBack));
  if (lowerBack && bendsBack) return { kind: "out", ...lowerBack };

  // 4. A helping muscle, or a back that holds up the weight. An injury comes before a pain.
  const holdsWeight =
    known?.pattern === "carry" ||
    (known?.pattern === "squat" && known.equipment.includes("barbell"));
  const helpers = [badOf(helping, body), holdsWeight ? lowerBack : null];
  const helper = helpers.find((bad) => bad?.state === "injury") ?? helpers.find((bad) => bad);
  return helper ? { kind: "light", ...helper } : null;
}

/** The state that decides about this exercise, `null` when it goes as planned. */
export function stateToday(e: Lift, body: Body, today: string): BodyState {
  return decide(e, body)?.state ?? null;
}

/** Without known muscles it is never left out. */
export function leftOut(e: Lift, body: Body): boolean {
  return decide(e, body)?.kind === "out";
}

const isMany = (name: string): boolean => name.endsWith("s");

const listOf = (parts: (string | number)[]): string =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

/** Such as "your left shoulder", "your back" or "both shoulders". */
function injuredPlace(area: InjuryArea, body: Body): string {
  const sides = sidesOf(body, area);
  if (sides.length === 2) return `both ${area}s`;
  // Something else has no name of its own
  const name = area === "other" ? "injury" : area;
  return `your ${[...sides, name].join(" ")}`;
}

/** An injury goes by its area and side, a pain by the part of the body. */
function placeOf({ state, muscle }: Bad, body: Body): string {
  const injury = body.injuries.find(({ area }) => musclesOf(area).includes(muscle));
  return state === "injury" && injury ? injuredPlace(injury.area, body) : `your ${partOf(muscle)}`;
}

const KEEP_LIGHT = "Keep it light";
const ALSO_WORKS = "This also works";
const STOP = "Stop if it hurts.";

/**
 * The whole sentence for a lighter day with these weights. `because` is its start, from the
 * `DayItem`.
 */
export function lightWhy(
  because: string,
  e: Pick<RoutineExercise, "catalogId" | "name" | "stepKg" | "timed">,
  sets: TargetSet[] | null,
): string {
  if (because === KEEP_LIGHT) return `${KEEP_LIGHT}. ${STOP}`;
  if (e.stepKg === 0)
    return `${because}. ${e.timed ? "Hold it shorter" : "Do fewer reps"}, and stop if it hurts.`;
  const weights = [...new Set(sets?.map(({ kg }) => kg).filter((kg) => kg > 0))];
  if (weights.length === 0) return `${because}. Start light, and stop if it hurts.`;
  const heaviest = Math.max(...weights);
  if (heaviest <= EMPTY_BAR_KG && nearEmptyBar(e, heaviest))
    return `${because}, so use an empty bar, or a lighter one.`;
  const kg = `${listOf(weights)} kg`;
  const what = isHelp(e.catalogId) ? `take ${kg} of help` : `do ${kg}`;
  // What has just healed doesn't need the warning
  return `${because}, so ${what} today.${because.startsWith(ALSO_WORKS) ? ` ${STOP}` : ""}`;
}

function outOf(decision: Decision, body: Body): Pick<DayItem, "why" | "ask"> {
  const place = placeOf(decision, body);
  if (decision.state === "injury") {
    const healed = isMany(place) ? "they are healed" : "it is healed";
    return {
      why: `It loads ${place}, so we leave it out until you say that ${healed}.`,
      ask: `This loads ${place}. Do it anyway?`,
    };
  }
  const hurts = isMany(place) ? "hurt" : "hurts";
  return {
    why: `${place.replace("your", "Your")} ${hurts}, so we leave it out today.`,
    ask: null,
  };
}

/** For an exercise as planned. It only says something when we can't check it. */
function plannedWhy({ muscles }: RoutineExercise, body: Body): string {
  if (muscles || body.injuries.length === 0) return "";
  const areas = [...new Set(body.injuries.map(({ area }) => area))];
  const places = listOf(areas.map((area) => injuredPlace(area, body)));
  return `We don't know which muscles this uses. Check if it loads ${places}.`;
}

function itemOf(e: RoutineExercise, key: string, body: Body, target: TargetSet[]): DayItem {
  const decision = decide(e, body);
  const item: DayItem = {
    key,
    kind: decision?.kind ?? "planned",
    muscle: decision?.muscle ?? null,
    why: "",
    because: null,
    sets: null,
    ask: null,
  };
  if (!decision) return { ...item, why: plannedWhy(e, body) };
  if (decision.kind === "out") return { ...item, ...outOf(decision, body) };
  const because = decision.care ? KEEP_LIGHT : `${ALSO_WORKS} ${placeOf(decision, body)}`;
  const sets = e.stepKg === 0 ? null : target.map((set) => ({ ...set, kg: lighterKg(e, set.kg) }));
  return { ...item, because, sets, why: lightWhy(because, e, sets) };
}

/**
 * Every exercise of a routine of lifts, in its order, and what isn't as planned. `targets` has the
 * full target of each key, before anything about the body, so a weight goes down once.
 * `asPlanned` doesn't count yet. A swim goes through `swimNow`.
 */
export function dayPlan(
  r: Routine,
  body: Body,
  today: string,
  targets: Record<string, TargetSet[]>,
  asPlanned: string[],
): { items: DayItem[]; changes: Change[] } {
  if (r.sport !== "lift") throw new Error("dayPlan is for lifts, and a swim goes through swimNow");
  const items: DayItem[] = [];
  const changes: Change[] = [];
  for (const e of r.exercises) {
    const key = e.catalogId ?? e.ownId ?? "";
    const item = itemOf(e, key, body, targets[key] ?? []);
    items.push(item);
    if (item.kind !== "planned")
      changes.push({ key, name: e.name, kind: item.kind, why: item.why });
  }
  return { items, changes };
}
