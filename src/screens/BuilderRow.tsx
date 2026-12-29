import { Image } from "expo-image";
import { memo, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { still } from "../catalog/media";
import type { RoutineExercise } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { BuilderEdit, type BuilderRowProps } from "./BuilderEdit";
import { DragHandle, type RowDrag } from "./useDragRows";
import { clock, counted, LARGE_TEXT, timeSaid } from "./words";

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

export function BuilderRow(p: BuilderRowProps) {
  const { exercise, letter, open } = p;
  const { name } = exercise;
  const { seen, said } = schemeOf(exercise);
  const superset = letter && `Superset ${letter}`;
  return (
    <RowShell
      name={name}
      seen={seen}
      label={[name, said, superset].filter(Boolean).join(", ")}
      badge={superset}
      picture={<Still catalogId={exercise.catalogId} name={name} />}
      // The page of an own exercise has no how to.
      pictureLabel={exercise.catalogId === null ? `Open ${name}` : `How to do ${name}`}
      onPicture={p.onShow}
      open={open}
      onToggle={p.onToggle}
      onPlace={p.onPlace}
      drag={p.drag}
      onUp={p.onUp}
      onDown={p.onDown}
    >
      {open && <BuilderEdit {...p} />}
    </RowShell>
  );
}

/** A row of a builder, of any sport. A tap opens what is inside it. */
export function RowShell(p: {
  name: string;
  /** The amount, once to see. `label` has everything to hear. */
  seen: string;
  label: string;
  badge?: string | null;
  /** What is different today. */
  note?: string;
  picture: ReactNode;
  pictureLabel: string;
  onPicture: () => void;
  open: boolean;
  onToggle: () => void;
  onPlace?: (place: { y: number; height: number }) => void;
  drag: RowDrag;
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const { open, drag } = p;
  const reduced = useReducedMotion();
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const { base, shift, finger, lifted } = drag;
  const dragged = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: lifted
          ? base + finger.get()
          : reduced
            ? base + shift
            : withTiming(base + shift, { duration: 150 }),
      },
    ],
  }));
  // With large text the name has a line of its own, so that no word is cut in two
  const toggle = (
    <Press
      label={p.label}
      state={{ expanded: open }}
      onPress={p.onToggle}
      scale={0.98}
      style={isLarge ? { ...styles.toggle, ...styles.under100 } : styles.toggle}
    >
      <View style={styles.text}>
        <Text testID="name" style={[styles.name, { color: colors.ink }]}>
          {p.name}
        </Text>
        <View style={styles.under}>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{p.seen}</Text>
          {p.badge && (
            <Text style={[styles.badge, { color: colors.ink, backgroundColor: colors.soft2 }]}>
              {p.badge}
            </Text>
          )}
        </View>
        {p.note ? <Text style={[styles.sub, { color: colors.ink }]}>{p.note}</Text> : null}
      </View>
      <Icon name={open ? "chevron-up" : "chevron-down"} />
    </Press>
  );
  return (
    <Animated.View
      testID="row"
      // The open one stands still when it moves, because the list scrolls along
      // With the animations of the phone off, a row could stay at the start of its move
      layout={open || drag.still || reduced ? undefined : LinearTransition.duration(180)}
      onLayout={({ nativeEvent: { layout } }) =>
        p.onPlace?.({ y: layout.y + base, height: layout.height })
      }
      style={[
        styles.row,
        { top: -base, borderColor: colors.line, backgroundColor: colors.bg },
        lifted && [styles.lifted, { borderColor: colors.ink }],
        dragged,
      ]}
    >
      <View style={[styles.head, isLarge && styles.wraps]}>
        <Press label={p.pictureLabel} onPress={p.onPicture} style={styles.picture}>
          {p.picture}
        </Press>
        {!isLarge && toggle}
        <DragHandle name={p.name} drag={drag} onUp={p.onUp} onDown={p.onDown} />
        {isLarge && toggle}
      </View>
      {p.children}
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
  lifted: { zIndex: 1, elevation: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 74 },
  wraps: { flexWrap: "wrap", justifyContent: "space-between", paddingTop: 9 },
  under100: { flex: 0, width: "100%" },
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
