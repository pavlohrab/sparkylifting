/**
 * What a routine is like today with your body as it is: what is left out, what is lighter, what gets
 * no more weight, and why.
 * Nothing here changes the routine or its targets.
 */
import { MUSCLE_NAME } from "../catalog/labels";
import { byId } from "../catalog/types";
import type { Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { daysBetween, musclesOf, NO_BODY, partOf } from "./body";
import type { Body, Injury, InjuryArea, Mark, Side } from "./body";
import { lastOver, sidesOf, stateOf } from "./bodyState";
import type { BodyState } from "./bodyState";
import { BAR_ON_BACK } from "./dayPlanLists";
import { badOf, decide, SHOULDER } from "./dayPlanRules";
import type { Bad, Decision } from "./dayPlanRules";
import { EMPTY_BAR_KG, lighterKg, nearEmptyBar } from "./loads";
import type { Routine, RoutineExercise } from "./routineTypes";
import type { Change, DayItem, Lift, TargetSet } from "./targetTypes";

export * from "./dayPlanLists";

/** The body as if this pain or injury were the only thing wrong. */
const onlyWith = (entry: Mark | Injury): Body =>
  "muscle" in entry ? { ...NO_BODY, marks: [entry] } : { ...NO_BODY, injuries: [entry] };

export const keyOf = ({ catalogId, ownId }: Lift): string => catalogId ?? ownId ?? "";

/**
 * 5. The first time back: the last pain or injury that is over, that changed this exercise on its
 * own, and that the exercise wasn't trained after. `null` while something open decides.
 */
export function firstTimeBack(e: Lift, body: Body): Mark | Injury | null {
  if (decide(e, body)) return null;
  const trainedAt = body.trained[keyOf(e)] ?? null;
  return lastOver(body, trainedAt, (entry) => decide(e, onlyWith(entry)) !== null);
}

type Held = { state: "sore" | "tired"; muscle: Muscle };

/**
 * 6. The last rule: the first main muscle that is sore, or else the first that isn't rested. A
 * muscle that only helps doesn't count.
 */
function heldBy({ muscles }: Lift, body: Body, today: string): Held | null {
  for (const state of ["sore", "tired"] as const) {
    const muscle = muscles?.main.find((each) => stateOf(each, body, today) === state);
    if (muscle) return { state, muscle };
  }
  return null;
}

/**
 * The state of the body that decides about this exercise, or `null`. It doesn't know about programs
 * or about what you do as planned.
 */
export function stateToday(e: Lift, body: Body, today: string): BodyState {
  const open = decide(e, body);
  if (open) return open.state;
  return firstTimeBack(e, body) ? "back" : (heldBy(e, body, today)?.state ?? null);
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

/** Until this many days after the end, a pain or an injury "has just healed". */
const JUST_HEALED_DAYS = 21;

const isLongOver = ({ to }: Mark | Injury, today: string): boolean =>
  !!to && daysBetween(to.day, today) > JUST_HEALED_DAYS;

/**
 * The left and the right of the area are both over, and this exercise wasn't trained since. Both
 * have just healed or neither has, because one sentence can't say it of only one of them.
 */
function areBothBack(e: Lift, { area }: Injury, body: Body, today: string): boolean {
  const trainedAt = body.trained[keyOf(e)] ?? null;
  const overOn = (side: Side) =>
    lastOver(
      body,
      trainedAt,
      (entry) => "area" in entry && entry.area === area && entry.side === side,
    );
  const [left, right] = [overOn("left"), overOn("right")];
  return !!left && !!right && isLongOver(left, today) === isLongOver(right, today);
}

/**
 * What healed, such as "your legs", "your back" or "your left knee". While another muscle of the
 * same part still hurts, only the muscle that healed, such as "your quads".
 */
function healedPlace(e: Lift, entry: Mark | Injury, bad: Bad, body: Body, today: string): string {
  if ("area" in entry && areBothBack(e, entry, body, today)) return `your ${entry.area}s`;
  const place = placeOf(bad, onlyWith(entry));
  const muscle = "muscle" in entry ? entry.muscle : bad.muscle;
  const part = partOf(muscle);
  // An injury with a name of its own, such as a knee, isn't the whole part
  if ("area" in entry && entry.area !== part) return place;
  const stillBad = [
    ...body.marks.filter(({ kind }) => kind === "hurt").map((mark) => mark.muscle),
    ...body.injuries.flatMap(({ area }) => musclesOf(area)),
  ];
  const isPartBad = stillBad.some((other) => partOf(other) === part);
  return isPartBad ? `your ${MUSCLE_NAME[muscle].toLowerCase()}` : place;
}

/** The start of the sentence for the first time back. */
function backBecause(e: Lift, entry: Mark | Injury, bad: Bad, body: Body, today: string): string {
  const place = healedPlace(e, entry, bad, body, today);
  // A pain that became a soreness hasn't healed yet
  const isSore = "muscle" in entry && body.marks.some(({ muscle }) => muscle === entry.muscle);
  if (isLongOver(entry, today) || isSore) return `It is your first time since ${place} hurt`;
  return `${place.replace("your", "Your")} ${isMany(place) ? "have" : "has"} just healed`;
}

const KEEP_LIGHT = "Keep it light";
const ALSO_WORKS = "This also works";
const STOP = "Stop if it hurts.";
const BAR_HURTS = "the bar hurts your arm";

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
  // With the bar it is two sentences already
  const ending = (what: string) =>
    because.includes(BAR_HURTS)
      ? `${because}, so ${what.toLowerCase()}.`
      : `${because}. ${what}, and stop if it hurts.`;
  if (e.stepKg === 0) return ending(e.timed ? "Hold it shorter" : "Do fewer reps");
  const weights = [...new Set(sets?.map(({ kg }) => kg).filter((kg) => kg > 0))];
  if (weights.length === 0) return ending("Start light");
  const heaviest = Math.max(...weights);
  // What has just healed doesn't need the warning
  const stop = because.startsWith(ALSO_WORKS) || /^Your .* hurts?$/.test(because) ? ` ${STOP}` : "";
  if (heaviest <= EMPTY_BAR_KG && nearEmptyBar(e, heaviest))
    return `${because}, so use an empty bar, or a lighter one.${stop}`;
  const kg = `${listOf(weights)} kg`;
  const what = isHelp(e.catalogId) ? `take ${kg} of help` : `do ${kg}`;
  return `${because}, so ${what} today.${stop}`;
}

/** Such as "Your shoulders hurt". */
function hurtsNow(decision: Decision, body: Body): string {
  const place = placeOf(decision, body);
  return `${place.replace("your", "Your")} ${isMany(place) ? "hurt" : "hurts"}`;
}

/**
 * When what makes this exercise lighter began to hurt: the open pain, also next to an injury, or
 * the one that is over on the first time back.
 */
function hurtSinceOf(e: Lift, body: Body, back: Mark | Injury | null): string | undefined {
  const pain = decide(e, { ...body, injuries: [] });
  const mark = pain
    ? body.marks.find(({ kind, muscle }) => kind === "hurt" && muscle === pain.muscle)
    : back && "muscle" in back
      ? back
      : null;
  return mark?.from.at;
}

/** Only an injury leaves an exercise out. */
function outOf(decision: Decision, body: Body): Pick<DayItem, "why" | "ask"> {
  const place = placeOf(decision, body);
  const healed = isMany(place) ? "they are healed" : "it is healed";
  return {
    why: `It loads ${place}, so we leave it out until you say that ${healed}.`,
    ask: `This loads ${place}. Do it anyway?`,
  };
}

/** For one that a person picked and the body leaves out, or `null`. */
export function notToday(e: Lift, body: Body): string | null {
  const decision = decide(e, body);
  return decision?.kind === "out" ? `Not today. It loads ${placeOf(decision, body)}.` : null;
}

/**
 * What makes this exercise lighter or leaves it out today, such as "your left shoulder". `null` when
 * no pain or injury does, neither an open one nor one that has just healed.
 */
export function badPlace(e: Lift, body: Body): string | null {
  const open = decide(e, body);
  if (open) return placeOf(open, body);
  const back = firstTimeBack(e, body);
  const healed = back && decide(e, onlyWith(back));
  return back && healed ? placeOf(healed, onlyWith(back)) : null;
}

/** Why it is left out, such as "your left shoulder is injured", or `null` when it isn't. */
export function outBecause(e: Lift, body: Body): string | null {
  const decision = decide(e, body);
  if (decision?.kind !== "out") return null;
  const place = placeOf(decision, body);
  return `${place} ${isMany(place) ? "are" : "is"} injured`;
}

/** What replaces a bar on the back. Both work the quads and the glutes, so they go together. */
const INSTEAD = byId("leg-press");

const turnsBadArm = ({ catalogId }: Lift, body: Body): boolean =>
  !!catalogId && BAR_ON_BACK.includes(catalogId) && badOf(SHOULDER, body) !== null;
const canTakeInstead = (body: Body): boolean => !!INSTEAD && !badOf(INSTEAD.primary, body);

/** For a bar on the back with a bad shoulder, when the first time back or rule 6 has its own `why`. */
const barHurts = (body: Body): string =>
  canTakeInstead(body) ? `If ${BAR_HURTS}, take the leg press.` : `Stop if ${BAR_HURTS}.`;

/**
 * For an exercise as planned. It only says something when we can't check it, or when a bar on the
 * back turns the arm of a bad shoulder. Less weight wouldn't change that.
 */
function plannedWhy(e: RoutineExercise, body: Body): string {
  if (turnsBadArm(e, body)) {
    const instead = canTakeInstead(body)
      ? "If that hurts, take a goblet squat or the leg press."
      : "Stop if that hurts.";
    return `The bar turns your arm back. ${instead}`;
  }
  if (e.muscles || body.injuries.length === 0) return "";
  const areas = [...new Set(body.injuries.map(({ area }) => area))];
  const places = listOf(areas.map((area) => injuredPlace(area, body)));
  return `We don’t know which muscles this uses. Check if it loads ${places}.`;
}

/** A lighter day never asks for as many reps as you can. */
const lighterSet = (e: RoutineExercise, { orMore: _, ...set }: TargetSet): TargetSet => ({
  ...set,
  kg: lighterKg(e, set.kg),
});

/** What a day with a sore or tired muscle doesn't add. On an assisted machine the weight is help. */
function addsNo({ catalogId, stepKg, timed }: RoutineExercise): string {
  if (stepKg === 0) return timed ? "we don’t add time" : "we don’t add reps";
  return isHelp(catalogId) ? "we don’t take away help" : "we don’t add weight";
}

/** With the next weight not suggested there is nothing that we don't add. */
function holdWhy(e: RoutineExercise, held: Held, body: Body, suggests: boolean): string {
  const { state, muscle } = held;
  const part = partOf(muscle);
  const is = isMany(part) ? "are" : "is";
  const what = state === "sore" ? `${is} sore` : "may not be rested yet";
  const why = `Your ${part} ${what}, so ${addsNo(e)} today.`;
  const said = suggests ? why : "";
  return turnsBadArm(e, body) ? [barHurts(body), said].filter(Boolean).join(" ") : said;
}

function itemOf(
  e: RoutineExercise,
  body: Body,
  today: string,
  target: TargetSet[],
  isAsPlanned: boolean,
  mayGoUp: boolean,
  suggests: boolean,
): DayItem {
  const planned: DayItem = {
    key: keyOf(e),
    kind: "planned",
    muscle: null,
    why: plannedWhy(e, body),
    because: null,
    sets: null,
    ask: null,
  };
  if (isAsPlanned) return planned;
  const open = decide(e, body);
  const back = firstTimeBack(e, body);
  const decision = open ?? (back && decide(e, onlyWith(back)));
  if (!decision) {
    // GZCLP and 5/3/1 set their own weights
    const held = e.program ? null : heldBy(e, body, today);
    if (!held || (held.state === "tired" && mayGoUp)) return planned;
    return { ...planned, kind: "hold", muscle: held.muscle, why: holdWhy(e, held, body, suggests) };
  }
  const { muscle } = decision;
  if (open?.kind === "out") return { ...planned, kind: "out", muscle, ...outOf(open, body) };
  let because = `${ALSO_WORKS} ${placeOf(decision, body)}`;
  if (back) {
    because = backBecause(e, back, decision, body, today);
    if (turnsBadArm(e, body)) because = `${barHurts(body)} ${because}`;
  } else if (decision.eased) because = hurtsNow(decision, body);
  else if (decision.care) because = KEEP_LIGHT;
  const sets = e.stepKg === 0 ? null : target.map((set) => lighterSet(e, set));
  const hurtSince = e.stepKg === 0 ? hurtSinceOf(e, body, back) : undefined;
  const why = lightWhy(because, e, sets);
  return { ...planned, kind: "light", muscle, because, sets, why, ...(hurtSince && { hurtSince }) };
}

/**
 * Every exercise of a routine of lifts, in its order, and what isn't as planned. `targets` has the
 * full target of each key, before anything about the body, so a weight goes down once.
 * `asPlanned` has the keys that you do as planned, whatever your body is like. A `hold` item has no
 * sets, because the last workout decides its weight. A muscle that isn't rested doesn't hold the keys
 * in `mayGoUp`, because it held them last time. A sore one still does. A swim goes through `swimNow`.
 */
export function dayPlan(
  r: Routine,
  body: Body,
  today: string,
  targets: Record<string, TargetSet[]>,
  asPlanned: string[],
  mayGoUp: string[] = [],
  suggests = true,
  /** The keys without a last time. There is nothing that we don’t add. */
  firstTime: string[] = [],
): { items: DayItem[]; changes: Change[] } {
  if (r.sport !== "lift") throw new Error("dayPlan is for lifts, and a swim goes through swimNow");
  const items: DayItem[] = [];
  const changes: Change[] = [];
  for (const e of r.exercises) {
    const key = keyOf(e);
    const isAsPlanned = asPlanned.includes(key);
    const isFree = mayGoUp.includes(key);
    const speaks = suggests && !firstTime.includes(key);
    const item = itemOf(e, body, today, targets[key] ?? [], isAsPlanned, isFree, speaks);
    items.push(item);
    if (item.kind !== "planned")
      changes.push({ key, name: e.name, kind: item.kind, why: item.why });
  }
  return { items, changes };
}
