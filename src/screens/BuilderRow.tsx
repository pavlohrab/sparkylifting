import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { LinearTransition } from "react-native-reanimated";
import { still } from "../catalog/media";
import type { RoutineExercise } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { BuilderEdit } from "./BuilderEdit";
import { clock, counted, timeSaid } from "./words";

export { counted };

const range = ({ repsMin, repsMax }: RoutineExercise, to: string) =>
  repsMin === repsMax ? `${repsMin}` : `${repsMin}${to}${repsMax}`;

/** The sets and rest, once to see and once to hear. */
function schemeOf(exercise: RoutineExercise): { seen: string; said: string } {
  const { sets, timed, program, restSeconds, repsMin, repsMax } = exercise;
  const rest = `rest ${clock(restSeconds)}`;
  const restWords = restSeconds >= 1 ? `rest ${timeSaid(restSeconds)}` : "no rest";
  const count = counted(sets, "set");
  if (program) return { seen: `${count}, ${rest}`, said: `${count}, ${restWords}` };
  const unit = `${timed ? "second" : "rep"}${repsMin === 1 && repsMax === 1 ? "" : "s"}`;
  return {
    seen: `${sets} × ${range(exercise, "–")}${timed ? " s" : ""}, ${rest}`,
    said: `${count} of ${range(exercise, " to ")} ${unit}, ${restWords}`,
  };
}

export type BuilderRowProps = {
  exercise: RoutineExercise;
  /** The letter of its superset. */
  letter: string | null;
  open: boolean;
  onToggle: () => void;
  /** Gets the exercise as it is by then, because a typed number may have come just before. */
  onChange: (next: (exercise: RoutineExercise) => RoutineExercise) => void;
  onRemove: () => void;
  onSwap: () => void;
  /** `null` when it can't. */
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onSuperset: (() => void) | null;
  /** `null` for an own exercise, which has no page. */
  onShow: (() => void) | null;
  onPlace: (place: { y: number; height: number }) => void;
};

export function BuilderRow(p: BuilderRowProps) {
  const { colors } = useTheme();
  const { exercise, letter, open } = p;
  const { name } = exercise;
  const { seen, said } = schemeOf(exercise);
  const superset = letter && `Superset ${letter}`;
  return (
    <Animated.View
      // The open one stands still when it moves, because the list scrolls along
      layout={open ? undefined : LinearTransition.duration(180)}
      onLayout={(e) => p.onPlace(e.nativeEvent.layout)}
      style={[styles.row, { borderColor: colors.line, backgroundColor: colors.bg }]}
    >
      <View style={styles.head}>
        {p.onShow ? (
          <Press label={`How to do ${name}`} onPress={p.onShow} style={styles.picture}>
            <Still catalogId={exercise.catalogId} name={name} />
          </Press>
        ) : (
          <Still catalogId={exercise.catalogId} name={name} />
        )}
        <Press
          label={[name, said, superset].filter(Boolean).join(", ")}
          state={{ expanded: open }}
          onPress={p.onToggle}
          scale={0.98}
          style={styles.toggle}
        >
          <View style={styles.text}>
            <Text testID="name" style={[styles.name, { color: colors.ink }]}>
              {name}
            </Text>
            <View style={styles.under}>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{seen}</Text>
              {superset && (
                <Text style={[styles.badge, { color: colors.ink, backgroundColor: colors.soft2 }]}>
                  {superset}
                </Text>
              )}
            </View>
          </View>
          <Icon name={open ? "chevron-up" : "chevron-down"} />
        </Press>
      </View>
      {open && <BuilderEdit {...p} />}
    </Animated.View>
  );
}

export const Still = memo(function Still({
  catalogId,
  name,
}: Pick<RoutineExercise, "catalogId" | "name">) {
  const { colors } = useTheme();
  if (catalogId === null)
    return (
      <View
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.still,
          styles.own,
          { backgroundColor: colors.soft, borderColor: colors.line },
        ]}
      >
        <Text maxFontSizeMultiplier={1.3} style={[styles.letter, { color: colors.ink }]}>
          {[...name.trim()][0]}
        </Text>
      </View>
    );
  return (
    <Image
      source={still(catalogId)}
      contentFit="cover"
      accessible={false}
      style={[styles.still, styles.drawn, { borderColor: colors.line }]}
    />
  );
});

const styles = StyleSheet.create({
  row: { borderBottomWidth: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 74 },
  picture: { minHeight: 52 },
  still: { width: 52, height: 52, borderWidth: 1, borderRadius: 12 },
  // The pictures are drawn on white, also in dark.
  drawn: { backgroundColor: "#fff" },
  own: { alignItems: "center", justifyContent: "center" },
  letter: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  toggle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 72 },
  text: { flex: 1, paddingVertical: 8 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  under: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  badge: {
    paddingHorizontal: 7,
    borderRadius: 6,
    fontFamily: FONT.semibold,
    fontSize: 13,
    overflow: "hidden",
  },
});
