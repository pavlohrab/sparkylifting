/** One part of the running swim. */
import type { ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { NEEDS, type Place } from "../core/poolPlace";
import { groups } from "../core/poolRows";
import type { PoolPart } from "../core/poolTypes";
import { doseText } from "../core/swim";
import { isLastTime } from "../core/swimSpeed";
import type { SwimCard } from "../core/swimCards";
import type { Repeats } from "../services/swimsTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { PoolFigure } from "../ui/PoolFigure";
import { Press } from "../ui/Press";
import { lengthsText } from "./poolWords";
import { clock, LARGE_TEXT } from "./words";

export function SwimPartCard(p: {
  card: SwimCard;
  /** Its place when another part has the same name, so that a screen reader tells them apart. */
  part: number | null;
  poolMeters: number;
  place: Place;
  /** The one to swim next has its drawing. */
  isNext: boolean;
  lowHands: boolean;
  /** `keep` does something for it, or `ask` comes first. */
  canKeep: boolean;
  canSayNoCorner: boolean;
  onTick: (repeats: Repeats) => void;
  onKeep: () => void;
  onNoCorner: () => void;
  /** Takes back an earlier "Do it anyway". */
  onTakeBack: (() => void) | undefined;
  /** What `onTakeBack` does. */
  takeBackLabel: string;
  /** Where the card is in the list. */
  onPlace: (y: number) => void;
  /** Takes back the last tap on this card. It stands where that button was. */
  onUndo: (() => void) | undefined;
  /** Its amounts, where it shows them. */
  amounts?: ReactNode;
  /** Shows or hides the amounts. Without it, there is nothing to show or they stay. */
  onToggle?: () => void;
}) {
  const { colors } = useTheme();
  // With large text the name has a line of its own, and the tick goes under it
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const { card } = p;
  const { now, of, ticked } = card;
  const full = now && { ...now, repeats: of };
  const spoken = p.part && full ? `Part ${p.part}, ${card.name}, ${doseText(full)},` : card.name;
  const lengths = full ? lengthsText(full, p.poolMeters) : "";
  const rest = full && full.restSeconds > 0 ? `Rest ${clock(full.restSeconds)}` : "";
  const isDone = ticked > 0;
  /** With some of it done, the tick does the rest. */
  const all = card.rows.length || of;
  const isAll = isDone && ticked >= all;
  const isDeep = !!now && NEEDS[now.part].includes("deep");
  const dose = full ? saidDose(card, full) : "";
  const isOpen = !!p.amounts;
  const words = (
    <>
      <Text style={[styles.name, { color: colors.ink }]}>{card.name}</Text>
      {full && <Text style={[styles.dose, { color: colors.ink }]}>{dose}</Text>}
      {ticked > 0 && ticked < of && (
        <Text style={[styles.dose, { color: colors.ink }]}>{`${ticked} of ${of} done`}</Text>
      )}
    </>
  );
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.line },
        isDone && [styles.done, { backgroundColor: colors.greenSoft }],
      ]}
      onLayout={(e) => p.onPlace(e.nativeEvent.layout.y)}
      {...(p.isNext && { testID: "next-part", accessibilityLabel: card.name })}
    >
      <View style={[styles.row, isLarge && styles.wraps]}>
        {p.onToggle ? (
          <Press
            label={[p.part && `Part ${p.part}`, card.name, dose].filter(Boolean).join(", ")}
            state={{ expanded: !!p.amounts }}
            onPress={p.onToggle}
            scale={0.98}
            style={{ ...styles.words, ...styles.toggle, ...(isLarge && styles.under100) }}
          >
            <View style={[styles.words, !isOpen && styles.line]}>{words}</View>
            <Icon name={p.amounts ? "chevron-up" : "chevron-down"} />
          </Press>
        ) : (
          <View style={[styles.words, !isOpen && styles.line, isLarge && styles.under100]}>
            {words}
          </View>
        )}
        {of > 0 && (
          <Press
            role="checkbox"
            state={{ checked: isAll || (isDone && "mixed") }}
            label={`${spoken} done`}
            onPress={() => p.onTick(isAll ? 0 : all)}
            style={{ ...styles.tick, backgroundColor: isAll ? colors.action : colors.soft2 }}
          >
            <Icon name="check" color={isAll ? colors.onAction : colors.ink} />
          </Press>
        )}
      </View>
      {card.closed && (
        <Text style={[styles.sub, { color: colors.redInk }]}>
          Not for today. Tick only what you swam.
        </Text>
      )}
      {card.why !== "" && <Text style={[styles.sub, { color: colors.redInk }]}>{card.why}</Text>}
      {p.amounts}
      {isOpen && (card.how !== "" || rest !== "" || lengths !== "") && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>
          {card.how !== "" && <Text>{card.how}</Text>}
          {card.how !== "" && rest !== "" && "\n"}
          {rest !== "" && <Text>{rest}</Text>}
          {(card.how !== "" || rest !== "") && lengths !== "" && "\n"}
          {lengths !== "" && <Text>{lengths}</Text>}
        </Text>
      )}
      {/* Below what is tapped, so that a tick moves nothing under the finger */}
      {p.isNext && now && (
        <PoolFigure
          part={now.part}
          moving
          large
          lowHands={p.lowHands}
          alone={p.place === "alone"}
        />
      )}
      {p.onUndo ? (
        <Button kind="soft" label="Undo" onPress={p.onUndo} />
      ) : (
        <>
          {p.canKeep && <Button kind="soft" label="Do as planned" onPress={p.onKeep} />}
          {p.onTakeBack && <Button kind="soft" label={p.takeBackLabel} onPress={p.onTakeBack} />}
          {p.canSayNoCorner && isDeep && ticked === 0 && !card.closed && isOpen && (
            <Button kind="soft" label="Not possible here" onPress={p.onNoCorner} />
          )}
        </>
      )}
    </View>
  );
}

/** As its rows are once one was changed, and the time of all of them after it. */
function saidDose({ rows, time, now, planned }: SwimCard, full: PoolPart): string {
  const alike = rows.length && now ? groups(rows) : [full];
  const amounts = alike.length === 1 ? doseText(alike[0]!) : alike.map(doseText).join("; ");
  if (!time) return amounts;
  return isLastTime({ now, planned })
    ? `${amounts}, last one ${time} s`
    : `${amounts}, ${clock(time)}`;
}

const styles = StyleSheet.create({
  card: { paddingVertical: 12, gap: 6, borderBottomWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  words: { flex: 1, minHeight: 48, justifyContent: "center" },
  // A part that isn't open is one line, which wraps where there is no room
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10 },
  wraps: { flexWrap: "wrap", justifyContent: "flex-end" },
  under100: { flex: 0, width: "100%" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  dose: { fontFamily: FONT.semibold, fontSize: SIZE.text, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  done: { marginHorizontal: -SIZE.gutter, paddingHorizontal: SIZE.gutter },
  tick: {
    width: 52,
    height: 52,
    borderRadius: SIZE.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
  },
});
