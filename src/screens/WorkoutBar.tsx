import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { LiveSession } from "../core/running";
import type { LiftingStackParamList } from "../navigation";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { restClock, useRestLeft } from "../ui/RestBar";
import { useRunning } from "./useRunning";

/** The running workout above the tabs. `onHeight` gets 0 when there is none. */
export function WorkoutBar({ onHeight }: { onHeight: (height: number) => void }) {
  const running = useRunning();
  return running && <Bar session={running.session} onHeight={onHeight} />;
}

function Bar(p: { session: LiveSession; onHeight: (height: number) => void }) {
  const { colors, dark } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const left = useRestLeft(p.session);
  const { onHeight } = p;
  useEffect(() => () => onHeight(0), [onHeight]);
  const sets = p.session.exercises.flatMap((e) => e.sets).filter((set) => !set.warmup);
  const done = sets.filter((set) => set.completedAt !== null).length;
  const ink = dark ? colors.bg : colors.ink;
  return (
    <View testID="workout bar" onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      <Press
        label={`Back to ${p.session.name}`}
        onPress={() => navigation.navigate("Workout")}
        style={{ ...styles.bar, backgroundColor: colors.timer }}
        scale={0.98}
      >
        <View style={styles.words}>
          <Text style={[styles.name, { color: ink }]}>{p.session.name}</Text>
          <Text style={[styles.sets, { color: ink }]}>{`${done} of ${sets.length} sets`}</Text>
        </View>
        {left > 0 && <Text style={[styles.name, { color: ink }]}>{restClock(left)}</Text>}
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
