import type { ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { MOST_SETS, type RoutineExercise } from "../core/routineTypes";
import type { RowDrag } from "./useDragRows";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { Stepper } from "../ui/Stepper";
import { clock, timeSaid } from "./words";

/** From this text size on, everything in the open part stands under each other. */
const LARGE_TEXT = 1.3;
const SETS = { least: 1, most: MOST_SETS, step: 1 };
const REST = { least: 0, most: 600, step: 15 };
const REPS = { least: 1, most: 100, step: 1 };
const SECONDS = { least: 5, most: 3600, step: 5 };

export type BuilderRowProps = {
  exercise: RoutineExercise;
  /** For a program lift that has no start yet. */
  start?: ReactNode;
  /** The letter of its superset. */
  letter: string | null;
  open: boolean;
  onToggle: () => void;
  /** Gets the exercise as it is by then, because a typed number may have come just before. */
  onChange: (next: (exercise: RoutineExercise) => RoutineExercise) => void;
  onRemove: () => void;
  onSwap: () => void;
  /** `null` when it can't. */
  drag: RowDrag;
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onSuperset: (() => void) | null;
  onShow: () => void;
  onPlace: (place: { y: number; height: number }) => void;
};

/** The open part of a row. */
export function BuilderEdit(p: BuilderRowProps) {
  const { exercise, onChange } = p;
  const { restSeconds, timed, program } = exercise;
  const reps = timed ? SECONDS : REPS;
  const unit = timed ? "seconds" : "reps";
  const seconds = timed ? { unit: "s" } : {};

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
      <Cell>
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
      </Cell>
    );
  };
  return (
    <Cells>
      {p.start}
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
            (repsMin, { repsMax }) => ({ repsMin: Math.min(repsMin, repsMax) }),
            seconds,
          )}
          {stepper(
            `Most ${unit}`,
            ({ repsMax }) => repsMax,
            reps,
            (repsMax, { repsMin }) => ({ repsMax: Math.max(repsMax, repsMin) }),
            seconds,
          )}
        </>
      )}
      <Cell>
        <Action label="Swap" onPress={p.onSwap} />
      </Cell>
      <Cell>
        <Action label="Move up" onPress={p.onUp} />
      </Cell>
      <Cell>
        <Action label="Move down" onPress={p.onDown} />
      </Cell>
      <Cell>
        <Action
          label={exercise.supersetGroup === null ? "Superset with next" : "Remove superset"}
          onPress={p.onSuperset}
        />
      </Cell>
      <Cell>
        <Action label="Remove" onPress={p.onRemove} danger />
      </Cell>
    </Cells>
  );
}

/** What can be changed in an open row. */
export function Cells({ children }: { children: ReactNode }) {
  // With the animations of the phone off, the view could stay at the start of its own
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(160)} style={styles.edit}>
      {children}
    </Animated.View>
  );
}

export function Cell({ children }: { children: ReactNode }) {
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  return <View style={[styles.cell, large && styles.wide]}>{children}</View>;
}

export function Action(p: {
  label: string;
  /** What a screen reader says, where several have the same label. */
  spoken?: string;
  onPress: (() => void) | null;
  danger?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Press
      label={p.spoken ?? p.label}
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
  edit: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2, paddingBottom: 16 },
  cell: { flexGrow: 1, flexBasis: "45%" },
  wide: { flexBasis: "100%" },
  action: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: SIZE.buttonRadius,
  },
  actionText: { textAlign: "center", fontFamily: FONT.bold, fontSize: 15 },
});
