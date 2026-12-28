import { StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { isHelp } from "../core/assisted";
import { type Body, momentOf } from "../core/body";
import { seeWhy } from "../core/capped";
import { keyOf, stateToday } from "../core/dayPlan";
import type { LiveExercise } from "../core/running";
import { holdAfter } from "../core/targets";
import type { LoggedSet, TargetSet } from "../core/targetTypes";
import { toTarget } from "../services/finishRecord";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { type Answer, OTHER, withChosen } from "./finishHurt";
import { Still } from "./BuilderRow";
import type { Lighter } from "./useNextTime";

export const doneSets = ({ sets }: LiveExercise) =>
  sets.filter((set) => !set.warmup && set.completedAt !== null);

/** "40 kg × 10, 9, 9", or each set when the weights differ. */
function brief(sets: (LoggedSet | TargetSet)[]) {
  const amount = (set: LoggedSet | TargetSet) => set.seconds ?? set.reps ?? 0;
  const unit = sets[0]?.seconds != null ? " s" : "";
  const kg = sets[0]?.kg ?? 0;
  if (sets.every((set) => set.kg === kg)) {
    return `${kg > 0 ? `${kg} kg × ` : ""}${sets.map(amount).join(", ")}${unit}`;
  }
  return sets.map((set) => `${set.kg} kg × ${amount(set)}${unit}`).join(", ");
}

/** Only for what the finish would hold, so no button does nothing. */
export function canRepeat(running: Running, e: LiveExercise, body: Body, answer: Answer): boolean {
  const { key } = e;
  const { day, states } = running;
  const planned =
    day.routine.sport === "lift"
      ? day.routine.exercises.find((one) => keyOf(one) === key)
      : undefined;
  if (planned?.program) return false;
  const hurt = running.hurt.some((one) => one.key === key) || answer.chosen[key] !== undefined;
  const now = planned
    ? stateToday(planned, withChosen(body, answer), momentOf(new Date()).day)
    : null;
  const held = (state: typeof now) =>
    holdAfter({
      ...{ done: doneSets(e).map(toTarget), planned: e.sets.length, state, pain: hurt },
      dayItem: day.items.find((item) => item.key === key) ?? null,
      from: day.targets[key]?.from ?? "rule",
      repeat: true,
    }) !== null;
  return held(states[key] ?? null) && held(now);
}

type Props = {
  running: Running;
  exercise: { key: string; name: string; live: LiveExercise | undefined };
  lighter: Lighter;
  answer: Answer;
  repeats: boolean;
  /** `undefined` when there is nothing to repeat. */
  onRepeat: (() => void) | undefined;
  isToday: boolean;
};

export function FinishNext(p: Props) {
  const { colors } = useTheme();
  const { running, answer } = p;
  const { key, name, live } = p.exercise;
  const next = p.lighter[key];
  const done = live ? doneSets(live) : [];
  const said = running.hurt.some((one) => one.key === key);
  const chosen = !said && answer.chosen[key] !== undefined;
  const pains = running.day.targets[key]?.pains ?? 0;

  let sets = done.length > 0 ? brief(done) : null;
  let why: string | null = null;
  if (chosen) {
    sets = null;
    why = seeWhy(pains + 1) ?? "It hurt, so it won’t get heavier.";
  } else if (next) {
    // Without what was done today, the preview must not ask for more than that
    const help = isHelp(key);
    const kgs = done.map((set) => set.kg);
    const bound = help ? Math.min(...kgs) : Math.max(...kgs);
    const isMore = done.length > 0 && next.sets.some(({ kg }) => (help ? kg < bound : kg > bound));
    sets = next.sets.length > 0 && !isMore ? brief(next.sets) : null;
    why = isMore
      ? "Next time is no harder than today."
      : (seeWhy(next.pains) ?? next.why.replace(/^Last time/, "Today"));
  } else {
    // Until the preview is read, and when it couldn't be
    why = seeWhy(pains) ?? (said ? "It hurt, so it won’t get heavier." : null);
    if (p.repeats) why = why ?? "You repeat today’s sets.";
    else if (answer.chosen[OTHER]) {
      why = `Something hurt${p.isToday ? " today" : ""}, so the weight stays.`;
    }
  }
  const catalogId = byId(key) ? key : null;

  return (
    <View style={styles.row}>
      <Still catalogId={catalogId} name={name} />
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
        {sets && (
          <Text style={[styles.name, { color: colors.ink }]}>
            {next || p.repeats ? sets : `Today ${sets}`}
          </Text>
        )}
        {why && <Text style={[styles.text, { color: colors.ink2 }]}>{why}</Text>}
        {p.onRepeat && (
          <Button
            kind="quiet"
            label={p.repeats ? "Use our suggestion" : "Repeat today’s sets"}
            onPress={p.onRepeat}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, paddingTop: 14 },
  grow: { flex: 1, alignItems: "flex-start", gap: 4 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
