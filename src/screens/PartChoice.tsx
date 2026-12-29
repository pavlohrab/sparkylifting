/** One part in Add parts. Open, it shows its amounts, and the sheet's button adds them. */
import { type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import { intensityOf, type PartInfo, type SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { IntensityRow } from "../ui/IntensityRow";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Cells } from "./BuilderEdit";
import { PartSteppers } from "./PartSteppers";
import { Figure } from "./PoolPartRow";
import { type formOf, partSaid } from "./poolWords";

/** `part`: what the button adds. `form`: as the pool has it. */
export type Offer = {
  part: PoolPart;
  form: ReturnType<typeof formOf>;
  note: string;
  /** Why these amounts, when the part was swum before. */
  why: string;
  how: string;
};

export function PartChoice(p: {
  info: PartInfo;
  offer: Offer;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  lowHands: boolean;
  /** What of it is in the routine, or empty. */
  added: string;
  open: boolean;
  onToggle: () => void;
  onChange: (next: (old: PoolPart) => PoolPart) => void;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const { colors } = useTheme();
  const { info, added, open, lowHands } = p;
  const { part, form, note, why, how } = p.offer;
  const { name } = form;
  const muscles = info.main.map((muscle) => MUSCLE_NAME[muscle]).join(", ");
  // Closed, an added part shows what was added and not the usual amounts
  const about = added && !open ? muscles : `${partSaid(form.part, p.poolMeters)}. ${muscles}`;
  return (
    <View
      testID={`add-${info.id}`}
      onLayout={p.onLayout}
      style={[styles.row, { borderColor: colors.line }]}
    >
      <Press
        label={[name, about, why, added, note].filter(Boolean).join(", ")}
        state={{ expanded: open }}
        onPress={p.onToggle}
        scale={0.98}
        style={styles.toggle}
      >
        <View style={styles.head}>
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Icon name={open ? "chevron-up" : "chevron-down"} />
        </View>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{about}</Text>
        {why !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{why}</Text>}
        {added !== "" && <Text style={[styles.sub, { color: colors.ink }]}>{added}</Text>}
        {note !== "" && <Text style={[styles.sub, { color: colors.ink }]}>{note}</Text>}
      </Press>
      {open && (
        <View style={styles.open}>
          <Cells>
            <PartSteppers
              part={part}
              place={p.place}
              poolMeters={p.poolMeters}
              level={p.level}
              live
              onChange={p.onChange}
            />
          </Cells>
          <IntensityRow
            value={intensityOf(part)}
            onChange={(intensity) => p.onChange((old) => ({ ...old, intensity }))}
          />
          <Figure part={part.part} moving large lowHands={lowHands} alone={p.place === "alone"} />
          <Text style={[styles.how, { color: colors.ink }]}>{how}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: 1 },
  toggle: { minHeight: 72, justifyContent: "center", paddingVertical: 9 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  open: { gap: 8, paddingBottom: 14 },
  how: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
