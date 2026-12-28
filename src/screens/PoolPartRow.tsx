/** A part of a pool routine in the builder, with its drawing and what can be changed. */
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { doseText } from "../core/swim";
import type { SwimRow } from "../core/swimNow";
import { FONT, SIZE, useTheme } from "../theme";
import { PoolFigure } from "../ui/PoolFigure";
import { Stepper } from "../ui/Stepper";
import { Action, Cell, Cells } from "./BuilderEdit";
import { RowShell } from "./BuilderRow";
import { formOf, howOf, lengthsText } from "./poolWords";
import { clock, timeSaid } from "./words";

type Amount = "repeats" | "meters" | "seconds" | "reps" | "restSeconds";

const LABEL: Record<Amount, string> = {
  repeats: "Repeats",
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

/** A drawing has many lines, so a change in one row draws the others not again. */
export const Figure = memo(PoolFigure);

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

export function PoolPartRow(p: {
  part: PoolPart;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  /** What comes today. */
  today: SwimRow | undefined;
  note: string;
  lowHands: boolean;
  open: boolean;
  onToggle: () => void;
  /** Gets the part as it is by then. */
  onChange: (next: (part: PoolPart) => PoolPart) => void;
  /** `null` when it can't. */
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onRemove: () => void;
  onPlace: (place: { y: number; height: number }) => void;
}) {
  const { colors } = useTheme();
  const { place, poolMeters, level, open } = p;
  const form = (part: PoolPart) => formOf(part, place, poolMeters, level);
  const { part, name, how } = form(p.part);
  const rest = part.restSeconds;
  const lengths = lengthsText(part, poolMeters);
  const drawing = { part: part.part, lowHands: p.lowHands, alone: place === "alone" };

  /** The part with another amount, or `null` when that changes nothing. */
  const withAmount = (old: PoolPart, key: Amount, value: number): PoolPart | null => {
    const least = leastOf(key, old, poolMeters);
    const next = { ...old, [key]: Math.min(MOST[key], Math.max(least, value)) };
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
    return (
      <Cell key={key}>
        <Stepper
          label={LABEL[key]}
          value={isRest ? clock(value) : String(value)}
          min={leastOf(key, part, poolMeters)}
          max={MOST[key]}
          onLess={less && (() => p.onChange((old) => step(old, key, -1) ?? old))}
          onMore={more && (() => p.onChange((old) => step(old, key, 1) ?? old))}
          onType={(typed) => {
            const unit = key === "meters" ? poolMeters : key === "repeats" ? roundOf(part) : 1;
            const whole = Math.max(unit, Math.round(typed / unit) * unit);
            p.onChange((old) => withAmount(old, key, unit === 1 ? typed : whole) ?? old);
          }}
          {...(isRest && { spoken: timeSaid(value) })}
          {...(key === "meters" && { unit: "m" })}
          {...(key === "seconds" && { unit: "s", spoken: timeSaid(value) })}
        />
      </Cell>
    );
  };

  const dose = doseText(part);
  return (
    <RowShell
      name={name}
      seen={rest ? `${dose}, rest ${clock(rest)}` : dose}
      label={[name, dose, rest && `rest ${timeSaid(rest)}`, p.note].filter(Boolean).join(", ")}
      note={p.note}
      picture={<Figure {...drawing} moving={false} />}
      pictureLabel={`How to do ${name}`}
      onPicture={p.onToggle}
      open={open}
      onToggle={p.onToggle}
      onPlace={p.onPlace}
    >
      {open && (
        <View style={styles.open}>
          <Figure {...drawing} moving large />
          <Text style={[styles.how, { color: colors.ink }]}>{howOf(p.today, part, how)}</Text>
          {lengths !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{lengths}</Text>}
          <Cells>
            {(["repeats", "meters", "seconds", "reps", "restSeconds"] as const).map(stepper)}
            <Cell>
              <Action label="Move up" onPress={p.onUp} />
            </Cell>
            <Cell>
              <Action label="Move down" onPress={p.onDown} />
            </Cell>
            <Cell>
              <Action label="Remove" onPress={p.onRemove} danger />
            </Cell>
          </Cells>
        </View>
      )}
    </RowShell>
  );
}

const styles = StyleSheet.create({
  open: { gap: 8 },
  how: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
