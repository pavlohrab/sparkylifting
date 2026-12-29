/** One part of the running swim. */
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NEEDS, type Place } from "../core/poolPlace";
import { doseText } from "../core/swim";
import type { SwimCard } from "../core/swimCards";
import type { Repeats } from "../services/swimsTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { PoolFigure } from "../ui/PoolFigure";
import { Press } from "../ui/Press";
import { Stepper } from "../ui/Stepper";
import { lengthsText } from "./poolWords";
import { clock } from "./words";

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
  /** What can be changed, for a part with nothing ticked. */
  change?: ReactNode;
}) {
  const { colors } = useTheme();
  const { card } = p;
  const { now, of, ticked } = card;
  const full = now && { ...now, repeats: of };
  const spoken = p.part && full ? `Part ${p.part}, ${card.name}, ${doseText(full)},` : card.name;
  const lengths = full ? lengthsText(full, p.poolMeters) : "";
  const rest = full && full.restSeconds > 0 ? `Rest ${clock(full.restSeconds)}` : "";
  const isAll = of > 0 && ticked >= of;
  const isDeep = !!now && NEEDS[now.part].includes("deep");
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.line },
        isAll && [styles.done, { backgroundColor: colors.greenSoft }],
      ]}
      onLayout={(e) => p.onPlace(e.nativeEvent.layout.y)}
      {...(p.isNext && { testID: "next-part", accessibilityLabel: card.name })}
    >
      <View style={styles.row}>
        <View style={styles.words}>
          <Text style={[styles.name, { color: colors.ink }]}>{card.name}</Text>
          {full && <Text style={[styles.dose, { color: colors.ink }]}>{doseText(full)}</Text>}
        </View>
        {of > 0 && (
          <Press
            role="checkbox"
            state={{ checked: isAll }}
            label={`${spoken} done`}
            onPress={() => p.onTick(isAll ? 0 : of)}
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
      {(card.how !== "" || rest !== "" || lengths !== "") && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>
          {card.how !== "" && <Text>{card.how}</Text>}
          {card.how !== "" && rest !== "" && "\n"}
          {rest !== "" && <Text>{rest}</Text>}
          {(card.how !== "" || rest !== "") && lengths !== "" && "\n"}
          {lengths !== "" && <Text>{lengths}</Text>}
        </Text>
      )}
      {of > 0 && (
        <View style={styles.counter}>
          <Stepper
            bare
            label="Done"
            back={isAll ? "bg" : "soft"}
            value={`${ticked} of ${of}`}
            onLess={ticked > 0 ? () => p.onTick((n) => n - 1) : null}
            onMore={
              ticked < of
                ? // A second quick tap never adds one more than planned
                  () => p.onTick((n) => Math.min(of, n + 1))
                : card.more
                  ? () => p.onTick((n) => n + 1)
                  : null
            }
          />
        </View>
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
          {p.canSayNoCorner && isDeep && ticked === 0 && !card.closed && (
            <Button kind="soft" label="Not possible here" onPress={p.onNoCorner} />
          )}
        </>
      )}
      {p.change}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 12, gap: 6, borderBottomWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  words: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  dose: { fontFamily: FONT.semibold, fontSize: SIZE.text, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  done: { marginHorizontal: -SIZE.gutter, paddingHorizontal: SIZE.gutter },
  counter: { width: 180 },
  tick: {
    width: 52,
    height: 52,
    borderRadius: SIZE.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
  },
});
