/** The muscles that got too few sets, on Train, with the routine that trains them. */
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Muscle } from "../catalog/types";
import { dayBefore, momentOf } from "../core/body";
import { dayPlan } from "../core/dayPlan";
import { routineFor } from "../core/due";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { dueTitle } from "../services/remindersTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";

type Due = { muscles: Muscle[]; routine: { id: string; name: string } | null };

export function DueCard() {
  const { colors } = useTheme();
  const { reminders, routines, body } = useServices();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const [due, setDue] = useState<Due | null>(null);
  const today = momentOf(new Date()).day;

  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const readAll = async (): Promise<Due> => {
      const muscles = (await reminders.due(today)).map((each) => each.muscle);
      const [saved, state] = await Promise.all([routines.list(), body.read(today)]);
      // What today's body leaves out doesn't count
      const trains = saved.flatMap((routine) => {
        if (routine.sport !== "lift") return [];
        const { items } = dayPlan(routine, state, today, {}, []);
        const main = routine.exercises.flatMap((exercise, i) =>
          items[i]?.kind === "out" ? [] : (exercise.muscles?.main ?? []),
        );
        return [{ id: routine.id, name: routine.name, muscles: main }];
      });
      return { muscles, routine: routineFor(muscles, trains) };
    };
    const update = () => {
      const now = ++last;
      readAll().then(
        (all) => {
          if (now === last) setDue(all);
        },
        (error: unknown) => addLog(`[Lifting] Could not read what is due: ${error}`, "ERROR"),
      );
    };
    update();
    const stop = routines.onChange(update);
    return () => {
      last = -1;
      stop();
    };
  }, [focused, reminders, routines, body, today]);

  if (!due?.muscles.length) return null;
  const { muscles, routine } = due;
  const snooze = () => {
    setDue(null);
    // A week from today
    reminders
      .snooze(dayBefore(today, -7))
      .catch((error: unknown) => addLog(`[Lifting] Could not snooze: ${error}`, "ERROR"));
  };
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {dueTitle(muscles)}
      </Text>
      {routine && (
        <Button
          kind="main"
          label={`Open ${routine.name}`}
          onPress={() => navigation.navigate("Builder", { routineId: routine.id })}
        />
      )}
      <Button kind="soft" label="Not this week" onPress={snooze} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 8, marginBottom: 20, borderRadius: SIZE.buttonRadius },
  title: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
