/** One part of the running swim. */
import { StyleSheet, Text, View } from "react-native";
import { NEEDS, type Place } from "../core/poolPlace";
import { doseText } from "../core/swim";
import type { SwimCard } from "../core/swimCards";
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
  poolMeters: number;
  place: Place;
  /** The one to swim next has its drawing. */
  isNext: boolean;
  lowHands: boolean;
  /** `keep` does something for it, or `ask` comes first. */
  canKeep: boolean;
  canSayNoCorner: boolean;
  onTick: (repeats: number) => void;
  onKeep: () => void;
  onNoCorner: () => void;
  /** Takes back an earlier "Do it anyway". */
  onTakeBack: (() => void) | undefined;
  /** Takes back the last tap on this card. It stands where that button was. */
  onUndo: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const { card } = p;
  const { now, of, ticked } = card;
  const full = now && { ...now, repeats: of };
  const lengths = full ? lengthsText(full, p.poolMeters) : "";
  const count = ticked > 0 || card.closed ? `${ticked} of ${of}` : `${of} planned`;
  const shown = ticked > 0 || card.closed ? ticked : of;
  const isDeep = !!now && NEEDS[now.part].includes("deep");
  return (
    <View style={[styles.card, { borderColor: colors.line }]}>
      {p.isNext && now && (
        <PoolFigure
          part={now.part}
          moving
          large
          lowHands={p.lowHands}
          alone={p.place === "alone"}
        />
      )}
      <View style={styles.row}>
        <View style={styles.words}>
          <Text style={[styles.name, { color: colors.ink }]}>{card.name}</Text>
          {full && <Text style={[styles.dose, { color: colors.ink }]}>{doseText(full)}</Text>}
        </View>
        {of > 0 && (
          <Press
            role="checkbox"
            state={{ checked: ticked > 0 }}
            label={`${card.name} done`}
            onPress={() => p.onTick(ticked > 0 ? 0 : of)}
            style={{ ...styles.tick, backgroundColor: ticked > 0 ? colors.action : colors.soft }}
          >
            <Icon name="check" color={ticked > 0 ? colors.onAction : colors.ink} />
          </Press>
        )}
      </View>
      {card.closed && (
        <Text style={[styles.sub, { color: colors.redInk }]}>
          Not for today. Tick only what you swam.
        </Text>
      )}
      {card.why !== "" && <Text style={[styles.sub, { color: colors.redInk }]}>{card.why}</Text>}
      {card.how !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{card.how}</Text>}
      {full && full.restSeconds > 0 && (
        <Text
          style={[styles.sub, { color: colors.ink2 }]}
        >{`Rest ${clock(full.restSeconds)}`}</Text>
      )}
      {lengths !== "" && <Text style={[styles.sub, { color: colors.ink2 }]}>{lengths}</Text>}
      {of > 1 && (
        <Stepper
          label="Repeats"
          value={count}
          onLess={shown > 0 ? () => p.onTick(shown - 1) : null}
          onMore={shown < of ? () => p.onTick(shown + 1) : null}
        />
      )}
      {p.onUndo ? (
        <Button kind="soft" label="Undo" onPress={p.onUndo} />
      ) : (
        <>
          {p.canKeep && <Button kind="soft" label="Do as planned" onPress={p.onKeep} />}
          {p.onTakeBack && <Button kind="soft" label="Not today" onPress={p.onTakeBack} />}
          {p.canSayNoCorner && isDeep && ticked === 0 && !card.closed && (
            <Button kind="soft" label="Not possible here" onPress={p.onNoCorner} />
          )}
        </>
      )}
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
  tick: {
    width: 56,
    height: 56,
    borderRadius: SIZE.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
  },
});
