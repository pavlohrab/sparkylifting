import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { still } from "../catalog/media";
import type { RoutineExercise } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Stepper } from "../ui/Stepper";

/** From this text size on, everything in the open part stands under each other. */
const LARGE_TEXT = 1.3;
const SETS = { least: 1, most: 20, step: 1 };
const REST = { least: 0, most: 600, step: 15 };
const REPS = { least: 1, most: 100, step: 1 };
const SECONDS = { least: 5, most: 3600, step: 5 };

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** "1 set", "2 sets" */
export const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** "1 minute 30 seconds" */
function timeSaid(seconds: number): string {
  const [minutes, left] = [Math.floor(seconds / 60), Math.floor(seconds % 60)];
  const parts = [minutes && counted(minutes, "minute"), left && counted(left, "second")];
  return parts.filter(Boolean).join(" ") || "0 seconds";
}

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
      {open && <Edit {...p} />}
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

function Edit(p: BuilderRowProps) {
  const { exercise, onChange } = p;
  const { restSeconds, timed, program } = exercise;
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  const reps = timed ? SECONDS : REPS;
  const unit = timed ? "seconds" : "reps";
  const seconds = timed ? { unit: "s" } : {};
  const cell = [styles.cell, large && styles.wide];

  const stepper = (
    label: string,
    valueOf: (exercise: RoutineExercise) => number,
    { least, most, step }: typeof SETS,
    set: (value: number, exercise: RoutineExercise) => Partial<RoutineExercise>,
    more?: { value?: string; unit?: string; spoken?: string },
  ) => {
    const value = valueOf(exercise);
    const to = (next: (value: number) => number) =>
      onChange((now) => ({ ...now, ...set(next(valueOf(now)), now) }));
    // Something imported can be outside the range, and never jumps back into it the wrong way.
    return (
      <View style={cell}>
        <Stepper
          label={label}
          value={String(value)}
          min={least}
          max={most}
          onType={(typed) => to(() => typed)}
          onLess={value > least ? () => to((old) => Math.max(least, old - step)) : null}
          onMore={value < most ? () => to((old) => Math.min(most, old + step)) : null}
          {...more}
        />
      </View>
    );
  };
  return (
    <Animated.View entering={FadeIn.duration(160)} style={styles.edit}>
      {!program &&
        stepper(
          "Sets",
          ({ sets }) => sets,
          SETS,
          (sets) => ({ sets }),
        )}
      {stepper(
        "Rest",
        (each) => each.restSeconds,
        REST,
        (value) => ({ restSeconds: value }),
        { value: clock(restSeconds), spoken: timeSaid(restSeconds) },
      )}
      {!program && (
        <>
          {stepper(
            `Fewest ${unit}`,
            ({ repsMin }) => repsMin,
            reps,
            (repsMin, { repsMax }) => ({ repsMin, repsMax: Math.max(repsMin, repsMax) }),
            seconds,
          )}
          {stepper(
            `Most ${unit}`,
            ({ repsMax }) => repsMax,
            reps,
            (repsMax, { repsMin }) => ({ repsMax, repsMin: Math.min(repsMax, repsMin) }),
            seconds,
          )}
        </>
      )}
      <View style={cell}>
        <Action label="Move up" onPress={p.onUp} />
      </View>
      <View style={cell}>
        <Action label="Move down" onPress={p.onDown} />
      </View>
      <View style={cell}>
        <Action
          label={exercise.supersetGroup === null ? "Superset with next" : "Remove superset"}
          onPress={p.onSuperset}
        />
      </View>
      <View style={cell}>
        <Action label="Remove" onPress={p.onRemove} danger />
      </View>
    </Animated.View>
  );
}

function Action(p: { label: string; onPress: (() => void) | null; danger?: boolean }) {
  const { colors } = useTheme();
  return (
    <Press
      label={p.label}
      disabled={!p.onPress}
      onPress={() => p.onPress?.()}
      style={{ ...styles.action, backgroundColor: colors.soft, opacity: p.onPress ? 1 : 0.45 }}
    >
      <Text style={[styles.actionText, { color: p.danger ? colors.redInk : colors.ink }]}>
        {p.label}
      </Text>
    </Press>
  );
}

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
  edit: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2, paddingBottom: 16 },
  cell: { flexGrow: 1, flexBasis: "45%" },
  wide: { flexBasis: "100%" },
  action: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
    paddingHorizontal: 10,
    borderRadius: SIZE.buttonRadius,
  },
  actionText: { textAlign: "center", fontFamily: FONT.bold, fontSize: 15 },
});
