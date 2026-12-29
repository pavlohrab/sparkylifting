/**
 * Why a target is what it is, from the sets of last time and the target itself. It never works out a
 * target of its own. A day, a pain and a long break have their reason elsewhere.
 */
import type { Hold } from "./targets";
import type { LoggedSet, TargetSet } from "./targetTypes";

export type Explanation = { kind: "start" | "rep" | "up" | "same" | "harder"; text: string };

/** `kept`: it was too hard to go up. */
export type OneStep = "up" | "down" | "kept";

type Input = {
  last: LoggedSet[];
  next: TargetSet[];
  range: [number, number];
  planned: number;
  /** How many sets there were, when some were added. It changes only the words. */
  had?: number | undefined;
  /** How many of those the person removed. */
  removed?: number;
  hold: Hold | null;
  /** A workout outside the routine had fewer sets, so only one step of it counts. */
  oneStep?: OneStep | null;
  /** The weight is help. */
  assisted: boolean;
  tooHard: boolean;
  /** The exercise has a weight. */
  weighted: boolean;
};

const ONE_MORE_REP = 1;
const MORE_SECONDS = 5;

export function explain(input: Input): Explanation {
  const { next, planned, hold, assisted, tooHard } = input;
  const [low, high] = input.range;
  const timed = next[0]?.seconds != null;
  const unit = timed ? "seconds" : "reps";
  const amount = (set: LoggedSet | TargetSet) => (timed ? set.seconds : set.reps) ?? 0;
  const done = input.last.filter(({ warmup }) => !warmup);
  const lastSet = done.at(-1);
  if (!lastSet) {
    const advice = timed
      ? "stop while you can still hold the position well"
      : input.weighted
        ? "pick a weight that leaves you about two more reps"
        : "stop when you have about two more reps left";
    return { kind: "start", text: `This is your first time, so ${advice}.` };
  }

  const ofHelp = assisted ? " of help" : "";
  const amounts = done.map(amount).join(", ");
  const hasMixedKg = !timed && done.some(({ kg }) => kg !== lastSet.kg);
  function lastTime(): string {
    if (hasMixedKg) {
      const each = done.map(({ kg, reps }) =>
        kg ? `${kg} kg × ${reps ?? 0}` : `${reps ?? 0} reps`,
      );
      return `Last time you did ${each.join(", ")}.`;
    }
    if (timed || done.every(({ kg }) => kg === 0)) return `Last time you did ${amounts} ${unit}.`;
    return `Last time you did ${lastSet?.kg} kg for ${amounts} reps.`;
  }
  const after = (kind: Explanation["kind"], why: string): Explanation => ({
    kind,
    text: `${lastTime()} ${why}`,
  });

  const first = next.find(({ kg }) => kg > 0) ?? next[0] ?? lastSet;
  /** The set of last time that belongs to this one. A missing one repeats the last. */
  const before = (index: number) => done[index] ?? lastSet;
  const isMore = (kg: number, than: number) => (assisted ? kg < than : kg > than);
  const isHeavier = next.some(({ kg }, i) => isMore(kg, before(i).kg));
  const isLighter = next.some(({ kg }, i) => isMore(before(i).kg, kg));
  const isSameKg = !isHeavier && !isLighter;
  const isSame = isSameKg && next.every((set, i) => amount(set) === amount(before(i)));
  const hasOneKg = next.every(({ kg }) => kg === first.kg);
  const isShorter =
    timed && isSameKg && next.some((set, i) => amount(set) < Math.min(high, amount(before(i))));
  const target =
    first.kg > 0 && !timed
      ? `${first.kg} kg${ofHelp} × ${amount(first)}`
      : `${amount(first)} ${unit}`;

  if (input.oneStep) {
    const { oneStep } = input;
    const only =
      oneStep === "kept"
        ? "and it felt too hard, so the routine does not go up"
        : `so the routine goes ${oneStep} only one step`;
    return after(
      oneStep === "up" ? "up" : "same",
      `That was ${done.length} of ${planned} sets, ${only}.`,
    );
  }
  // Only two too hard days in a row make it lighter
  if (tooHard && !isHeavier && hasOneKg && (isLighter || isShorter)) {
    const isOneTime = next.every((set) => amount(set) === amount(first));
    const use = isLighter
      ? `use ${first.kg} kg${ofHelp}`
      : isOneTime
        ? `use ${amount(first)} seconds`
        : "hold the sets a little shorter";
    return after("same", `It was too hard two times in a row, so ${use}.`);
  }
  switch (hold?.reason) {
    case "day":
    case "injury":
    case "pain":
      return after("same", `Your target stays ${target}.`);
    case "repeat":
      return after("same", "You chose to repeat the sets of last time.");
    case "unfinished":
    case undefined:
      break;
  }
  // What the person removed isn't missing, though the target waits for all of them
  const isShort = hold?.reason === "unfinished" || (done.length < planned && isSameKg);
  if (isShort && input.removed && done.length + input.removed >= planned)
    return after("same", `Your target stays ${target}.`);
  if (isShort)
    return after(
      "same",
      `You did ${done.length} of ${Math.max(planned, input.had ?? 0)} sets, so the target stays the same.`,
    );
  if (hasMixedKg && hasOneKg && first.kg === lastSet.kg && isLighter && before(0).kg > 0) {
    const was = before(0).kg;
    const tooMuch = assisted ? `${was} kg of help was not enough` : `${was} kg was too heavy`;
    return after("same", `${tooMuch}, so use ${first.kg} kg for every set.`);
  }
  if (hasMixedKg && isSame)
    return after("same", "The weights were different, so do the same again.");
  if (tooHard && isSame) return after("same", "It felt too hard, so do the same again.");
  if (tooHard && isSameKg && first.kg > 0) {
    const kept = assisted ? "help does not go down" : "weight does not go up";
    return after("same", `It felt too hard, so the ${kept}.`);
  }

  // A time over the top comes down to it, which is not the same and not a reason for more
  if (tooHard && isSameKg && timed)
    return after("same", "It felt too hard, so don’t hold it longer than before.");

  const reachedTop = done.length >= planned && done.every((set) => amount(set) >= high);
  if (isHeavier && !isLighter) {
    const reached = reachedTop ? `You reached ${high} on every set, so try` : "Try";
    return after("up", `${reached} ${first.kg} kg${ofHelp} for ${amount(first)} ${unit}.`);
  }
  if (isSameKg) {
    if (reachedTop && next.every((set) => amount(set) === high))
      return after(
        "harder",
        `You reached ${high} ${unit} on every set, so you can try a harder version.`,
      );
    if (done.some((set) => amount(set) < low))
      return after(
        "same",
        first.kg > 0 && !timed
          ? `Keep ${first.kg} kg${ofHelp} until every set reaches ${low} reps.`
          : `Add a little until every set reaches ${low} ${unit}.`,
      );
    const add = timed ? MORE_SECONDS : ONE_MORE_REP;
    const isOneStep = next.every(
      (set, i) => amount(set) === Math.min(high, amount(before(i)) + add),
    );
    if (isOneStep && !isSame) {
      // The top of the range can be less than a whole step away
      const isCut = next.some((set, i) => {
        const was = amount(before(i));
        return was < high && amount(set) - was < add;
      });
      const step = timed ? `${MORE_SECONDS} more seconds` : "one more rep";
      const more = isCut ? `${high} seconds` : step;
      const where = done.some((set) => amount(set) >= high)
        ? `the sets below ${high}`
        : "every set";
      return after("rep", `Try ${more} on ${where}.`);
    }
    if (isSame) return after("same", "Do the same again.");
  }

  // A program or a new rep range can change the sets in other ways
  const kind = isHeavier && !isLighter ? "up" : "same";
  if (hasOneKg) return after(kind, `Your target is ${target}.`);
  return after(kind, `The heaviest set is ${Math.max(...next.map(({ kg }) => kg))} kg${ofHelp}.`);
}
