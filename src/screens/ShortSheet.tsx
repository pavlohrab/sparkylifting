import { useEffect, useEffectEvent } from "react";
import { StyleSheet, Text } from "react-native";
import { leftOut } from "../core/dayPlan";
import { shorten } from "../core/shorten";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { counted } from "./BuilderRow";
import type { LiftRoutine } from "./TrainRow";
import type { useStart } from "./TrainWorkout";
import { useBody } from "./useBody";

type Start = ReturnType<typeof useStart>["start"];
const SHORT_MINUTES = [15, 20];

/** A shorter version of a routine, for today. */
export function ShortSheet(p: { routine: LiftRoutine | null; onClose: () => void; start: Start }) {
  const { colors } = useTheme();
  const body = useBody(p.routine !== null);
  const { routine, onClose, start } = p;
  // With all of it left out, the start says why
  const isAllOut = !!body && !!routine?.exercises.every((each) => leftOut(each, body));
  const tell = useEffectEvent((all: LiftRoutine) => {
    onClose();
    void start(all);
  });
  useEffect(() => {
    if (routine && isAllOut) tell(routine);
  }, [routine, isAllOut]);
  return (
    <Sheet title="How much time do you have?" open={routine !== null} onClose={onClose}>
      {routine &&
        body &&
        !isAllOut &&
        SHORT_MINUTES.map((minutes) => {
          const exercises = shorten(routine.exercises, minutes, body);
          const what = exercises
            .map((each) => `${each.name}, ${counted(each.sets, "set")}`)
            .join(". ");
          return (
            <Press
              key={minutes}
              label={`${minutes} minutes, ${what}`}
              onPress={() => {
                onClose();
                void start({ ...routine, exercises });
              }}
              style={{ ...styles.row, borderColor: colors.line }}
            >
              <Text style={[styles.name, { color: colors.ink }]}>{`${minutes} minutes`}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>{what}</Text>
            </Press>
          );
        })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, justifyContent: "center", paddingVertical: 8, borderBottomWidth: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
