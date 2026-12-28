/** Training and Appearance in Settings. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Appearance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import { momentOf } from "../core/body";
import { addLog } from "../log";
import { MAX_GOAL, MIN_GOAL, type ReminderSettings, TRACKED } from "../services/remindersTypes";
import type { Effort, Training } from "../services/settingsTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { Stepper } from "../ui/Stepper";
import { SwitchRow } from "../ui/SwitchRow";
import { useToast } from "../ui/Toast";
import { ReminderSwitch } from "./ReminderSwitch";

const EFFORT: [Effort, string, string][] = [
  ["words", "Reps you had left", "0 means you could not do one more."],
  ["rir", "RIR", "Reps in reserve. The same number under its short name."],
  [
    "rpe",
    "RPE",
    "Rate of perceived exertion. 10 means nothing was left, 8 means two reps were left.",
  ],
  ["off", "Off", "We don’t ask."],
];

type Open = "effort" | "watch" | "goal" | null;

export function TrainingRows() {
  const { colors, dark } = useTheme();
  const { settings, reminders, workout } = useServices();
  const { show } = useToast();
  const { fontScale } = useWindowDimensions();
  const [training, setTraining] = useState<Training | null>(null);
  const [week, setWeek] = useState<ReminderSettings | null>(null);
  const [open, setOpen] = useState<Open>(null);

  const read = useCallback(async () => {
    try {
      setTraining(await settings.training());
      setWeek(await reminders.read());
    } catch (error) {
      addLog(`[Lifting] Could not read the training settings: ${error}`, "ERROR");
    }
  }, [settings, reminders]);
  useFocusEffect(useCallback(() => void read(), [read]));

  if (!training || !week) return null;

  const save = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      addLog(`[Lifting] Could not save the training settings: ${error}`, "ERROR");
      show("It couldn’t be saved. Try again.");
    }
    await read();
  };
  const suggest = () =>
    save(async () => {
      await settings.setTraining({ suggest: !training.suggest });
      await workout.suggestChanged(momentOf(new Date()).day);
    });
  const theme = () =>
    save(async () => {
      await settings.setTraining({ dark: !dark });
      Appearance.setColorScheme(dark ? "light" : "dark");
    });
  // Shown before it is saved, so that a quick second tap starts from it
  const watch = (muscle: Muscle) => {
    const watched = week.watched.includes(muscle)
      ? week.watched.filter((one) => one !== muscle)
      : [...week.watched, muscle];
    setWeek({ ...week, watched });
    return save(() => reminders.setWatched(watched));
  };
  const goal = (sets: number) => {
    setWeek({ ...week, goal: sets });
    return save(() => reminders.setGoal(sets));
  };

  const row = (label: string, value: string, sheet: Open) => (
    <Press
      label={`${label}, ${value}`}
      onPress={() => setOpen(sheet)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      {/* Wide enough for its longest word, or else the value goes to the next line */}
      <Text style={[styles.label, { flexBasis: ROOM * fontScale, color: colors.ink }]}>
        {label}
      </Text>
      <Text style={[styles.value, { color: colors.ink2 }]}>{value}</Text>
    </Press>
  );
  const note = (text: string) => <Text style={[styles.note, { color: colors.ink2 }]}>{text}</Text>;
  const sheet = (name: Exclude<Open, null>, title: string, children: React.ReactNode) => (
    <Sheet
      title={title}
      open={open === name}
      onClose={() => setOpen(null)}
      footer={<Button kind="main" label="Done" onPress={() => setOpen(null)} />}
    >
      <View style={styles.sheet}>{children}</View>
    </Sheet>
  );
  const heading = (text: string) => (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
      {text}
    </Text>
  );

  return (
    <View style={styles.sections}>
      <View>
        {heading("Training")}
        <SwitchRow
          label="Suggest the next weight"
          on={training.suggest}
          onPress={() => void suggest()}
        />
        {note(
          "We suggest weight and reps for each set. When this is off, we fill in your last sets.",
        )}
        <ReminderSwitch />
        {note("We remind you when a muscle got fewer than 4 sets in the last 8 days.")}
        {row("Effort after a set", EFFORT.find(([key]) => key === training.effort)![1], "effort")}
        {row("Muscles to watch", `${week.watched.length} of ${TRACKED.length}`, "watch")}
        {row("Weekly goal for each muscle", `${week.goal} sets`, "goal")}
      </View>
      <View>
        {heading("Appearance")}
        <SwitchRow label="Dark theme" on={dark} onPress={() => void theme()} />
      </View>

      {sheet(
        "effort",
        "Effort after a set",
        <>
          {note("You can note how many more reps you could have done. It is optional.")}
          {EFFORT.map(([key, name, text]) => (
            <Press
              key={key}
              label={`${name}. ${text}`}
              state={{ selected: training.effort === key }}
              onPress={() => void save(() => settings.setTraining({ effort: key }))}
              style={{ ...styles.row, borderColor: colors.line }}
            >
              <View style={styles.label}>
                <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
                {note(text)}
              </View>
              {training.effort === key && <Icon name="check" />}
            </Press>
          ))}
        </>,
      )}
      {sheet(
        "watch",
        "Muscles to watch",
        <>
          {note("We remind you about these and check them in your plan.")}
          <View style={styles.chips}>
            {TRACKED.map((muscle) => (
              <Chip
                key={muscle}
                label={MUSCLE_NAME[muscle]}
                on={week.watched.includes(muscle)}
                onPress={() => void watch(muscle)}
              />
            ))}
          </View>
        </>,
      )}
      {sheet(
        "goal",
        "Weekly goal for each muscle",
        <>
          <Stepper
            label="Weekly goal"
            value={String(week.goal)}
            unit="sets"
            onLess={week.goal > MIN_GOAL ? () => void goal(week.goal - 1) : null}
            onMore={week.goal < MAX_GOAL ? () => void goal(week.goal + 1) : null}
          />
          {note(
            "More weekly sets build more muscle, but each extra set adds less (Pelland et al., 2026). The American College of Sports Medicine recommends 10 or more sets a week for growth (Currier et al., 2026). When time is short, do at least 4 (Iversen et al., 2021).",
          )}
        </>,
      )}
    </View>
  );
}

const ROOM = 8 * SIZE.text;

const styles = StyleSheet.create({
  sections: { gap: 18 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    minHeight: SIZE.button,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  label: { flexGrow: 1, flexShrink: 1, fontFamily: FONT.bold, fontSize: SIZE.text },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  value: { fontFamily: FONT.medium, fontSize: SIZE.text },
  note: { fontFamily: FONT.medium, fontSize: SIZE.small },
  sheet: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
