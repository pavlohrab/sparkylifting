import { StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { isHelp } from "../core/assisted";
import { type Body, momentOf } from "../core/body";
import { keyOf, stateToday } from "../core/dayPlan";
import type { LiveExercise } from "../core/running";
import { holdAfter } from "../core/targets";
import type { LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import { toTarget } from "../services/finishRecord";
import type { Running } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { type Answer, withChosen } from "./finishHurt";
import { Still } from "./BuilderRow";

export const doneSets = ({ sets }: LiveExercise) =>
  sets.filter((set) => !set.warmup && set.completedAt !== null);

/** "40 kg × 10, 9, 9", or each set when the weights differ. */
export function brief(sets: (LoggedSet | TargetSet)[]) {
  const amount = (set: LoggedSet | TargetSet) => set.seconds ?? set.reps ?? 0;
  const unit = sets[0]?.seconds != null ? " s" : "";
  const kg = sets[0]?.kg ?? 0;
  if (sets.every((set) => set.kg === kg)) {
    return `${kg > 0 ? `${kg} kg × ` : ""}${sets.map(amount).join(", ")}${unit}`;
  }
  // A set without a weight is said by its reps or seconds
  return sets
    .map((set) =>
      set.kg ? `${set.kg} kg × ${amount(set)}${unit}` : `${amount(set)}${unit || " reps"}`,
    )
    .join(", ");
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
  /** What `finish` will give for it, when we know. */
  next: TargetView | undefined;
  repeats: boolean;
  /** `undefined` when there is nothing to repeat. */
  onRepeat: (() => void) | undefined;
};

/** It hurt, it is left out, or it is less than what was done today. */
function isLighter(key: string, done: LoggedSet[], { sets, pains, from }: TargetView) {
  if (sets.length === 0 || pains > 0 || from === "pain" || from === "light") return true;
  // More help is lighter
  const sign = isHelp(key) ? -1 : 1;
  const heaviest = (of: (LoggedSet | TargetSet)[]) => Math.max(...of.map(({ kg }) => sign * kg));
  return heaviest(sets) < heaviest(done);
}

export function FinishNext({ running, exercise, next, repeats, onRepeat }: Props) {
  const { colors } = useTheme();
  const { key, name, live } = exercise;
  const hurt = running.hurt.some((one) => one.key === key);
  const done = live ? doneSets(live) : [];
  // What the suggestion has already is nothing to choose
  const isSame =
    !!next &&
    next.sets.length === done.length &&
    next.sets.every(({ kg, reps, seconds }, i) => {
      const set = done[i]!;
      return set.kg === kg && set.reps === reps && set.seconds === seconds;
    });
  const offers =
    onRepeat && (repeats || (!!next && !hurt && !isSame && !isLighter(key, done, next)));
  // Nothing was done, so nothing is said to come from how it went. From the third pain on it is
  const isUntried = done.length === 0 && !!next && next.pains > 0 && next.pains < 3;
  const why =
    next &&
    !isUntried &&
    (repeats && !isLighter(key, done, next)
      ? "You repeat today’s sets."
      : next.why.replace(/^Last time/, "Today"));
  const catalogId = byId(key) ? key : null;

  return (
    <View style={styles.row}>
      <Still catalogId={catalogId} name={name} />
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
        {next && next.sets.length > 0 && (
          <Text style={[styles.name, { color: colors.ink }]}>{brief(next.sets)}</Text>
        )}
        {why && <Text style={[styles.text, { color: colors.ink2 }]}>{why}</Text>}
        {offers && (
          // Its words start where the text above starts, without the room of a button
          <View style={styles.flush}>
            <Button
              kind="quiet"
              label={repeats ? "Use our suggestion" : "Repeat today’s sets"}
              onPress={onRepeat}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, paddingTop: 14 },
  grow: { flex: 1, alignItems: "flex-start", gap: 4 },
  flush: { marginLeft: -18 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
