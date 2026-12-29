/** The amounts of a part of the running swim, and the way to take an open one out. */
import { StyleSheet, Text, View } from "react-native";
import { intensityOf, type SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { Intensity, PoolPart } from "../core/poolTypes";
import { doseText } from "../core/swim";
import type { SwimCard } from "../core/swimCards";
import type { Repeats } from "../services/swimsTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { IntensityRow } from "../ui/IntensityRow";
import { Stepper } from "../ui/Stepper";
import { Cell, Cells } from "./BuilderEdit";
import { PartSteppers } from "./PartSteppers";
import { formOf } from "./poolWords";

/** A ticked part: what was swum. It says so in the record and changes no routine. */
export function SwumAmounts(p: {
  card: SwimCard;
  now: PoolPart;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  onTick: (n: Repeats) => void;
  onChange: (next: (part: PoolPart) => PoolPart) => void;
}) {
  const { colors } = useTheme();
  const { card, onTick } = p;
  const { ticked, of, more, atMost } = card;
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink2 }]}>What you did</Text>
      <Cells>
        <Cell>
          <Stepper
            label="Repeats"
            back="bg"
            value={String(ticked)}
            onLess={ticked > 1 ? () => onTick((n) => Math.max(1, n - 1)) : null}
            // The service holds it at what today allows
            onMore={ticked < of || more ? () => onTick((n) => n + 1) : null}
          />
        </Cell>
        <PartSteppers
          part={p.now}
          place={p.place}
          poolMeters={p.poolMeters}
          level={p.level}
          ticked={{ atMost }}
          onChange={p.onChange}
        />
      </Cells>
      <IntensityRow
        value={intensityOf(p.now)}
        {...(atMost && { most: intensityOf(atMost) })}
        onChange={(intensity) => p.onChange((part) => ({ ...part, intensity }))}
      />
    </View>
  );
}

export function SwimPartChange(p: {
  part: PoolPart;
  /** As the card says it today. */
  today: PoolPart | null;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  onChange: (next: (part: PoolPart) => PoolPart) => void;
  onRemove: () => void;
  /** The hardest that today allows. */
  most: Intensity;
}) {
  const { colors } = useTheme();
  const planned = formOf(p.part, p.place, p.poolMeters, p.level).part;
  // Today can make it less, so the two numbers are told apart
  const differs = !p.today || doseText(planned) !== doseText(p.today);
  return (
    <View style={styles.wrap}>
      {differs && <Text style={[styles.label, { color: colors.ink2 }]}>Planned</Text>}
      <Cells>
        <PartSteppers
          part={p.part}
          place={p.place}
          poolMeters={p.poolMeters}
          level={p.level}
          onChange={p.onChange}
        />
      </Cells>
      <IntensityRow
        value={Math.min(intensityOf(p.part), p.most) as Intensity}
        most={p.most}
        onChange={(intensity) => p.onChange((part) => ({ ...part, intensity }))}
      />
      <Button kind="danger" label="Remove" onPress={p.onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
