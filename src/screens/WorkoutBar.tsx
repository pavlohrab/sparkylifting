import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { RunView } from "../cardio/services/types";
import { hasNoParts } from "../core/swimCards";
import type { LiveSession } from "../core/running";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { restClock, useRestLeft } from "../ui/RestBar";
import { useCardioRun } from "./useCardioRun";
import { useRunning } from "./useRunning";
import { partsText, useSwim } from "./useSwim";

/** The running workout above the tabs. `onHeight` gets 0 when there is none. */
export function WorkoutBar({ onHeight }: { onHeight: (height: number) => void }) {
  const running = useRunning();
  const cardio = useCardioRun();
  if (cardio) return <CardioBar view={cardio} onHeight={onHeight} />;
  if (!running) return null;
  const Shown = running.pool ? SwimBar : LiftBar;
  return <Shown session={running.session} onHeight={onHeight} />;
}

type Props = { session: LiveSession; onHeight: (height: number) => void };

function LiftBar(p: Props) {
  const left = useRestLeft(p.session);
  const sets = p.session.exercises.flatMap((e) => e.sets).filter((set) => !set.warmup);
  const done = sets.filter((set) => set.completedAt !== null).length;
  return (
    <Bar
      {...p}
      screen="Workout"
      text={p.session.exercises.length ? `${done} of ${sets.length} sets` : "No exercises yet"}
    >
      {left > 0 ? restClock(left) : ""}
    </Bar>
  );
}

function SwimBar(p: Props) {
  const { cards } = useSwim();
  const pool = useRunning()?.pool;
  const text = pool && hasNoParts(pool) ? "No parts yet" : cards ? partsText(cards) : "";
  return <Bar {...p} screen="Swim" text={text} />;
}

function CardioBar({ view, onHeight }: { view: RunView; onHeight: (height: number) => void }) {
  return (
    <Bar
      session={view.running.session}
      onHeight={onHeight}
      screen="CardioRun"
      text={view.parts > 1 ? `part ${view.part} of ${view.parts}` : ""}
    >
      {view.paused
        ? "Paused"
        : view.step.open
          ? restClock(Math.floor(view.spent))
          : `${restClock(Math.ceil(view.left))} left`}
    </Bar>
  );
}

type Shown = {
  session: { name: string };
  onHeight: (height: number) => void;
  screen: "Workout" | "Swim" | "CardioRun";
  text: string;
  children?: string;
};

function Bar(p: Shown) {
  const { colors, dark } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const { onHeight } = p;
  useEffect(() => () => onHeight(0), [onHeight]);
  const ink = dark ? colors.bg : colors.ink;
  return (
    <View testID="workout bar" onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      <Press
        label={`Back to ${p.session.name}`}
        onPress={() => navigation.navigate(p.screen)}
        style={{ ...styles.bar, backgroundColor: colors.timer }}
        scale={0.98}
      >
        <View style={styles.words}>
          <Text style={[styles.name, { color: ink }]}>{p.session.name}</Text>
          <Text style={[styles.sets, { color: ink }]}>{p.text}</Text>
        </View>
        {!!p.children && <Text style={[styles.name, { color: ink }]}>{p.children}</Text>}
        <Icon name="chevron-up" color={ink} />
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    paddingVertical: 4,
    paddingHorizontal: SIZE.gutter,
  },
  words: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 6 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text, fontVariant: ["tabular-nums"] },
  sets: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
