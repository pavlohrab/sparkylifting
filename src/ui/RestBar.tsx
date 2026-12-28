import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type LiveSession, restLeft } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "./Press";
import { useToastAbove } from "./Toast";

/** Often enough that a second is never shown late. Only a new second draws again. */
const often = (tell: () => void) => {
  const timer = setInterval(tell, 250);
  return () => clearInterval(timer);
};

/** The seconds of the rest by the clock, so they are right after the phone slept. */
export function useRestLeft(session: LiveSession): number {
  return useSyncExternalStore(often, () => restLeft(session, new Date().toISOString()));
}

export const restClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What comes after the rest. In a superset the first of the group with an open set. */
function nextAfter({ exercises, rest }: LiveSession): string {
  const from = exercises.find((e) => e.sets.some((set) => set.id === rest?.setId));
  const group = from?.supersetGroup ?? null;
  const own = group === null ? [from] : exercises.filter((e) => e.supersetGroup === group);
  const next = [...own, ...exercises].find((e) => e?.sets.some((set) => set.completedAt === null));
  return !next || next === from ? "your next set" : next.name;
}

type Props = {
  /** With a rest. */
  session: LiveSession;
  /** One low row, while the number pad needs the room. */
  slim: boolean;
  onChange: (seconds: number) => void;
  onSkip: () => void;
  onEnd: () => void;
};

export function RestBar({ session, slim, onChange, onSkip, onEnd }: Props) {
  const { colors, dark } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const left = useRestLeft(session);
  const { width, fontScale } = useWindowDimensions();
  // Large text on a narrow screen. The words would push the sets off it
  const tight = width / fontScale < NARROW;
  const [height, setHeight] = useState(0);
  useToastAbove(left > 0 ? height : 0);
  const end = useEffectEvent(onEnd);
  const isOver = left === 0;
  useEffect(() => {
    if (isOver) end();
  }, [isOver]);
  if (isOver || !session.rest) return null;
  // Dark letters on the orange, in both themes
  const ink = dark ? colors.bg : colors.ink;
  const share = Math.min(1, left / session.rest.seconds);
  return (
    <View
      testID="rest"
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={[
        styles.bar,
        { backgroundColor: colors.timer, paddingBottom: 12 + bottom },
        tight && styles.tight,
        slim && styles.slim,
      ]}
    >
      <View style={slim || tight ? styles.grow : styles.words}>
        <Text maxFontSizeMultiplier={slim ? 1.3 : undefined} style={[styles.clock, { color: ink }]}>
          {restClock(left)}
        </Text>
        {!slim && !tight && (
          <Text style={[styles.next, { color: ink }]}>{`Rest, then ${nextAfter(session)}`}</Text>
        )}
      </View>
      <View style={styles.buttons}>
        <Choice
          label="15 seconds less"
          text="−15"
          slim={slim}
          ink={ink}
          onPress={() => onChange(-15)}
        />
        <Choice
          label="15 seconds more"
          text="+15"
          slim={slim}
          ink={ink}
          onPress={() => onChange(15)}
        />
        <Choice label="Skip rest" text="Skip" slim={slim} ink={ink} onPress={onSkip} />
      </View>
      <View style={[styles.line, { width: `${share * 100}%`, backgroundColor: ink }]} />
    </View>
  );
}

function Choice(p: {
  label: string;
  text: string;
  slim: boolean;
  ink: string;
  onPress: () => void;
}) {
  return (
    <Press label={p.label} onPress={p.onPress} style={styles.choice}>
      <Text
        maxFontSizeMultiplier={p.slim ? 1.3 : undefined}
        style={[styles.choiceText, { color: p.ink }]}
      >
        {p.text}
      </Text>
    </Press>
  );
}

/** dp of width for each step of the text size. 320 at 200% has 160. */
const NARROW = 240;

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: SIZE.gutter,
  },
  tight: { paddingHorizontal: 8 },
  // The pad under it has the room at the bottom of the phone
  slim: { paddingTop: 4, paddingBottom: 6 },
  grow: { flexGrow: 1 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 120 },
  clock: { fontFamily: FONT.semibold, fontSize: 30, fontVariant: ["tabular-nums"] },
  next: { fontFamily: FONT.medium, fontSize: SIZE.small },
  buttons: { flexDirection: "row", gap: 4 },
  choice: {
    minWidth: 52,
    minHeight: SIZE.button,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceText: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  line: { position: "absolute", left: 0, bottom: 0, height: 6 },
});
