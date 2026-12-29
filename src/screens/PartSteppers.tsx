/** The amounts of a pool part that can be changed, in the builder and in the running swim. */
import type { SwimLevel } from "../core/poolParts";
import { asShown, type Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { Stepper } from "../ui/Stepper";
import { Cell } from "./BuilderEdit";
import { formOf } from "./poolWords";
import { clock, timeSaid } from "./words";

type Amount = "repeats" | "meters" | "seconds" | "reps" | "restSeconds";

const LABEL: Record<Amount, string> = {
  repeats: "Sets",
  meters: "Distance",
  seconds: "Time",
  reps: "Reps",
  restSeconds: "Rest",
};
const MOST: Record<Amount, number> = {
  repeats: 40,
  meters: 3000,
  seconds: 1800,
  reps: 30,
  restSeconds: 600,
};
/** From here on, the time of a part goes in larger steps. */
const LONG = 120;

/** Each stroke of a medley has its own length, so only the number of rounds can change. */
const isMedley = ({ part }: PoolPart) => part === "strokes" || part.startsWith("med");

function leastOf(key: Amount, part: PoolPart, poolMeters: number): number {
  if (key === "repeats") return roundOf(part);
  if (key === "meters") return Math.min(poolMeters, part.meters ?? poolMeters);
  if (key === "seconds") return Math.min(10, part.seconds ?? 10);
  return key === "reps" ? 1 : 0;
}

/** The four lengths of a medley with a rest after each stay together. */
const roundOf = (part: PoolPart) => (isMedley(part) && part.meters === 25 ? 4 : 1);

function stepped(value: number, key: Amount, by: -1 | 1, part: PoolPart, poolMeters: number) {
  if (key === "meters") {
    // Always to a wall
    return by > 0
      ? (Math.floor(value / poolMeters) + 1) * poolMeters
      : (Math.ceil(value / poolMeters) - 1) * poolMeters;
  }
  if (key === "seconds") return value + by * ((by > 0 ? value >= LONG : value > LONG) ? 30 : 5);
  if (key === "restSeconds") return value + by * 5;
  return value + by * (key === "repeats" ? roundOf(part) : 1);
}

/** One cell for each amount that the part has. They go inside `Cells`. */
export function PartSteppers(p: {
  part: PoolPart;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  /** A ticked part: its repeats are beside it, and today can hold the others at these. */
  ticked?: { atMost: PoolPart | undefined };
  /** Only this amount, where the table has the others. */
  only?: Amount;
  /** Also while a number is typed, where nothing is saved yet. */
  live?: boolean;
  /** Gets the part as it is by then. */
  onChange: (next: (part: PoolPart) => PoolPart) => void;
}) {
  const { place, poolMeters, level, ticked } = p;
  const mostOf = (key: Amount) => (key !== "restSeconds" && ticked?.atMost?.[key]) || MOST[key];
  const form = (part: PoolPart) => formOf(part, place, poolMeters, level);
  const { part } = form(p.part);

  /** The part with another amount, or `null` when that changes nothing. */
  const withAmount = (given: PoolPart, key: Amount, value: number): PoolPart | null => {
    // A step starts from what is on the screen, which in a long pool ends at a wall
    const old = asShown(given, place, poolMeters, level);
    const least = leastOf(key, old, poolMeters);
    const next = { ...old, [key]: Math.min(mostOf(key), Math.max(least, value)) };
    // The form of a public pool can keep an amount as it is
    return form(next).part[key] === form(old).part[key] ? null : next;
  };
  const step = (old: PoolPart, key: Amount, by: -1 | 1) =>
    withAmount(old, key, stepped(form(old).part[key] ?? 0, key, by, old, poolMeters));
  const stepper = (key: Amount) => {
    const value = part[key];
    if (value === undefined || (key === "meters" && isMedley(part))) return null;
    // The jumps of a repeat say how long it is
    if (key === "seconds" && part.reps) return null;
    const less = step(p.part, key, -1);
    const more = step(p.part, key, 1);
    if (!less && !more) return null;
    const isRest = key === "restSeconds";
    const isClock = isRest || (key === "seconds" && value >= 60);
    // As the table of a running part says it: in lengths, where the part ends at a wall
    const inLengths = key === "meters" && value % poolMeters === 0;
    const each = inLengths ? poolMeters : 1;
    return (
      <Cell key={key}>
        <Stepper
          label={inLengths ? "Lengths" : LABEL[key]}
          value={isClock ? clock(value) : String(value / each)}
          min={leastOf(key, part, poolMeters) / each}
          max={mostOf(key) / each}
          {...(ticked && { back: "bg" as const })}
          live={p.live}
          onLess={less && (() => p.onChange((old) => step(old, key, -1) ?? old))}
          onMore={more && (() => p.onChange((old) => step(old, key, 1) ?? old))}
          onType={(number) => {
            const typed = number * each;
            const unit = key === "meters" ? poolMeters : key === "repeats" ? roundOf(part) : 1;
            const whole = Math.max(unit, Math.round(typed / unit) * unit);
            p.onChange((old) => withAmount(old, key, unit === 1 ? typed : whole) ?? old);
          }}
          {...(isRest && { spoken: timeSaid(value) })}
          {...(key === "meters" && !inLengths && { unit: "m" })}
          {...(key === "seconds" && { spoken: timeSaid(value), ...(!isClock && { unit: "s" }) })}
        />
      </Cell>
    );
  };

  const amounts = (["repeats", "meters", "seconds", "reps", "restSeconds"] as const).filter(
    (key) => !ticked || key !== "repeats",
  );
  return <>{(p.only ? [p.only] : amounts).map(stepper)}</>;
}
