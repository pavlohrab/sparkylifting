/**
 * What a pain or an injury that lasts does to one exercise: leave it out, make it lighter or
 * nothing.
 */
import { byId } from "../catalog/types";
import type { Muscle } from "../catalog/types";
import { musclesOf } from "./body";
import type { Body } from "./body";
import {
  BACK_LIGHT,
  BACK_OUT,
  CARE,
  GRIP,
  KNEE_LIGHT,
  SHOULDER_LIGHT,
  SHOULDER_OUT,
  SHRUGS,
  WRIST,
} from "./dayPlanLists";
import type { Lift } from "./targetTypes";

export const SHOULDER = musclesOf("shoulder");
const KNEE = musclesOf("knee");
/** Pain in the elbow or the wrist is marked here. */
const FOREARMS: Muscle[] = ["forearms"];
/** Traps that hurt count as the back too. An injured back is only the other two. */
const BACK: Muscle[] = ["lower-back", "upper-back", "traps"];

export type Bad = { state: "injury" | "hurt"; muscle: Muscle };
/**
 * `care`: a light shoulder exercise that stays. `eased`: a pain alone would leave it out, and a
 * pain only makes things lighter.
 */
export type Decision = Bad & { kind: "out" | "light"; care?: true; eased?: true };

const isInjured = (muscle: Muscle, body: Body): boolean =>
  body.injuries.some(({ area }) => musclesOf(area).includes(muscle));
const isHurting = (muscle: Muscle, body: Body): boolean =>
  body.marks.some((mark) => mark.kind === "hurt" && mark.muscle === muscle);

/** The first of the muscles that is injured, or else the first that hurts. */
export function badOf(muscles: Muscle[], body: Body): Bad | null {
  const injured = muscles.find((muscle) => isInjured(muscle, body));
  if (injured) return { state: "injury", muscle: injured };
  const hurting = muscles.find((muscle) => isHurting(muscle, body));
  return hurting ? { state: "hurt", muscle: hurting } : null;
}

/** Only an injury leaves an exercise out. `null`: as planned. */
export function decide(lift: Lift, body: Body): Decision | null {
  const injured = byRules(lift, { ...body, marks: [] });
  if (injured?.kind === "out") return injured;
  const all = byRules(lift, body);
  return all?.kind === "out" ? { ...all, kind: "light", eased: true } : all;
}

/** The rules, from strong to weak. The first one that fits decides. */
function byRules({ catalogId, muscles }: Lift, body: Body): Decision | null {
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

  // 1. A main muscle. An injured knee allows the hinges where it hardly bends, unless the muscle
  // itself hurts. Those go on to rule 4.
  const spared = main.filter(
    (muscle) =>
      !!known && KNEE_LIGHT.includes(known.id) && KNEE.includes(muscle) && !isHurting(muscle, body),
  );
  const mainBad = badOf(
    main.filter((muscle) => !spared.includes(muscle)),
    body,
  );
  if (mainBad) return { kind: "out", ...mainBad };

  // 2. Pressing over your head, dips, hanging and the rest of the list, with a bad shoulder
  const strainsShoulder =
    !!known && (SHOULDER_OUT.includes(known.id) || known.pattern === "vertical-push");
  if (shoulder && strainsShoulder) return { kind: "out", ...shoulder };

  // 3. Bending or throwing with a bad back
  const usesLowerBack = [...main, ...helping].includes("lower-back");
  const bendsBack =
    !!known && (BACK_OUT.includes(known.id) || (known.pattern === "hinge" && usesLowerBack));
  if (lowerBack && bendsBack) return { kind: "out", ...lowerBack };

  // 4. A helping muscle, a knee that hardly bends, any part of a shoulder that works or that the
  // data leaves out, a back that holds up the weight, or an elbow and a wrist that pull, hold or
  // carry it. An injury comes before a pain.
  const usesShoulder =
    [...main, ...helping].some((muscle) => SHOULDER.includes(muscle)) ||
    (!!known && SHOULDER_LIGHT.includes(known.id));
  const holdsWeight =
    known?.pattern === "carry" ||
    (known?.pattern === "squat" && known.equipment.includes("barbell")) ||
    (!!known && (BACK_LIGHT.includes(known.id) || SHRUGS.includes(known.id)));
  const usesForearms =
    main.includes("biceps") ||
    main.includes("triceps") ||
    known?.pattern === "horizontal-pull" ||
    known?.pattern === "vertical-pull" ||
    known?.pattern === "carry" ||
    known?.pattern === "horizontal-push" ||
    known?.pattern === "vertical-push" ||
    (!!known && (GRIP.includes(known.id) || WRIST.includes(known.id)));
  const helpers = [
    badOf([...helping, ...spared], body),
    usesShoulder ? shoulder : null,
    holdsWeight ? lowerBack : null,
    usesForearms ? badOf(FOREARMS, body) : null,
  ];
  const helper = helpers.find((bad) => bad?.state === "injury") ?? helpers.find((bad) => bad);
  return helper ? { kind: "light", ...helper } : null;
}
