/** A part of a pool routine in the builder, with its drawing and what can be changed. */
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { intensityOf, type SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { doseText } from "../core/swim";
import { targetText } from "../core/swimSpeed";
import type { SwimRow } from "../core/swimNow";
import { FONT, SIZE, useTheme } from "../theme";
import { IntensityRow } from "../ui/IntensityRow";
import { PoolFigure } from "../ui/PoolFigure";
import { Action, Cell, Cells } from "./BuilderEdit";
import { RowShell } from "./BuilderRow";
import { PartSteppers } from "./PartSteppers";
import { formOf, howOf, lengthsText } from "./poolWords";
import type { RowDrag } from "./useDragRows";
import { clock, timeSaid } from "./words";

/** A drawing has many lines, so a change in one row draws the others not again. */
export const Figure = memo(PoolFigure);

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
  drag: RowDrag;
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

  const dose = doseText(part);
  const target = targetText(p.part, p.poolMeters);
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
      drag={p.drag}
      onUp={p.onUp}
      onDown={p.onDown}
    >
      {open && (
        <View style={styles.open}>
          <Cells>
            <PartSteppers
              part={p.part}
              place={place}
              poolMeters={poolMeters}
              level={level}
              onChange={p.onChange}
            />
          </Cells>
          <IntensityRow
            value={intensityOf(p.part)}
            onChange={(intensity) => p.onChange((old) => ({ ...old, intensity }))}
          />
          <Cells>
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
          <Figure {...drawing} moving large />
          <Text style={[styles.how, { color: colors.ink }]}>{howOf(p.today, part, how)}</Text>
          {lengths !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{lengths}</Text>}
          {target !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{target}</Text>}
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
