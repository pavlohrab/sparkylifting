/** The weekly review: one row on Train, and a sheet with its changes. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { byId } from "../catalog/types";
import { keyOf } from "../core/dayPlan";
import type { Routine } from "../core/routineTypes";
import type { Lighter, ReviewItem, WeekReview } from "../services/reviewTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { Still } from "./BuilderRow";
import { brief } from "./FinishNext";
import { useRunning } from "./useRunning";
import { nameOf, restSaid, setsOf, type Shown, useWeekReview } from "./useWeekReview";
import { counted } from "./words";

type Review = ReturnType<typeof useWeekReview>;

export function WeekReviewRow({ today }: { today: string }) {
  const { colors } = useTheme();
  const isRunning = !!useRunning();
  const review = useWeekReview(today, isRunning);
  const [open, setOpen] = useState(false);
  const row = isRunning ? null : rowOf(review.shown, review.waiting);
  if (!row) {
    // So that it doesn't open by itself when the row comes back
    if (open) setOpen(false);
    return null;
  }
  const [title, sub] = row;
  return (
    <>
      <Press
        label={`${title}, ${sub}`}
        onPress={() => setOpen(true)}
        scale={0.98}
        style={{ ...styles.row, borderColor: colors.line }}
      >
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{title}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{sub}</Text>
        </View>
        <Icon name="chevron-right" size={18} />
      </Press>
      <Sheet
        title="Weekly review"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <Button
            kind="soft"
            label="Done"
            disabled={review.busy}
            onPress={() => void review.done(() => setOpen(false))}
          />
        }
      >
        <Changes review={review} />
      </Sheet>
    </>
  );
}

/** The title and the line below it, or `null` when there is nothing to say. */
function rowOf(shown: Shown | null, waiting: Lighter | null): [string, string] | null {
  if (waiting)
    return [`${waiting.name} is lighter`, `It has ${counted(waiting.sets, "set")} next time.`];
  if (!shown) return null;
  const { review, made, gone } = shown;
  const title = "Weekly review";
  if (review.kind === "lighter")
    return [title, `${counted(review.down.lifts.length, "exercise")} went down.`];
  const open = review.items.filter(({ key }) => !made[key] && !gone.includes(key));
  const count = Object.keys(made).length;
  const [first] = open;
  if (!first) return count ? [title, `${counted(count, "change")} made`] : null;
  if (open.length > 1) return [title, `You can change ${open.length} exercises.`];
  const is = first.kind === "easy" ? "is easy for you now." : "isn’t going up.";
  return [title, `${first.name} ${is}`];
}

function Changes({ review }: { review: Review }) {
  const { shown, waiting } = review;
  return (
    <>
      {shown?.review.kind === "changes" && (
        <>
          {shown.review.items
            .filter(({ key }) => !shown.gone.includes(key))
            .map((item) => (
              <Item key={item.key} item={item} review={review} />
            ))}
        </>
      )}
      {shown?.review.kind === "lighter" ? (
        <LighterChange found={shown.review} review={review} />
      ) : (
        waiting && (
          <Did
            text={`${waiting.name} has ${counted(waiting.sets, "set")} next time.`}
            label="Undo"
            busy={review.busy}
            onUndo={() => void review.undo("lighter")}
          />
        )
      )}
    </>
  );
}

function Item({ item, review }: { item: ReviewItem; review: Review }) {
  const { colors } = useTheme();
  const made = review.shown?.made[item.key];
  return (
    <View style={[styles.change, { borderColor: colors.line }]}>
      <View style={styles.exercise}>
        <Still catalogId={item.now.catalogId} name={item.name} />
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{item.name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{whyOf(item)}</Text>
        </View>
      </View>
      {made ? (
        <Did
          text={made.text}
          label={`Undo for ${item.name}`}
          busy={review.busy}
          onUndo={() => void review.undo(item.key)}
        />
      ) : (
        <Button
          kind="main"
          label={buttonOf(item, review.routines)}
          said={`${buttonOf(item, review.routines)}, ${item.name}`}
          disabled={review.busy}
          onPress={() => void review.take(item)}
        />
      )}
    </View>
  );
}

function whyOf(item: ReviewItem): string {
  if (item.kind === "easy")
    return `You reached ${item.reps} reps on every set in your last 2 workouts.`;
  const { best, now, offer } = item;
  const said = `Your last 3 workouts didn’t go past ${amounts(best, " seconds")}.`;
  if (offer.kind === "rest") return `${said} You rest ${restSaid(now.restSeconds)}.`;
  return offer.kind === "sets" ? `${said} You do ${counted(now.sets, "set")}.` : said;
}

/** `brief`, and what the numbers count when no weight says it. */
function amounts(sets: Parameters<typeof brief>[0], seconds: string): string {
  const text = brief(sets);
  if (sets[0]?.kg) return text;
  return sets[0]?.seconds == null ? `${text} reps` : text.replace(/ s$/, seconds);
}

function buttonOf({ offer, routineId }: ReviewItem, routines: Routine[]): string {
  switch (offer.kind) {
    case "rest":
      return `Rest ${restSaid(offer.seconds)}`;
    case "sets":
      return `Do ${offer.sets} sets`;
    case "swap":
      return `Swap for ${nameOf(offer.to)}`;
    case "harder": {
      const sets = setsOf(routines, routineId, offer.to) + 1;
      return `Do ${counted(sets, "set")} of ${nameOf(offer.to)}`;
    }
  }
}

function LighterChange(p: { found: Extract<WeekReview, { kind: "lighter" }>; review: Review }) {
  const { colors } = useTheme();
  const { down, name, sets, of } = p.found;
  const made = p.review.shown?.made.lighter;
  const all = p.review.routines.flatMap((routine) =>
    routine.sport === "lift" ? routine.exercises : [],
  );
  return (
    <>
      <Text style={[styles.text, { color: colors.ink }]}>
        {`${counted(down.lifts.length, "exercise")} went down in ${down.workouts} workouts that felt too hard.`}
      </Text>
      {down.lifts.slice(0, 3).map(({ key, before, after }) => {
        const exercise = all.find((each) => keyOf(each) === key);
        const called = exercise?.name ?? byId(key)?.name ?? "";
        return (
          <View key={key} style={[styles.exercise, styles.down, { borderColor: colors.line }]}>
            <Still catalogId={exercise?.catalogId ?? null} name={called} />
            <View style={styles.grow}>
              <Text style={[styles.name, { color: colors.ink }]}>{called}</Text>
              <Text style={[styles.sub, { color: colors.ink2 }]}>
                {`${amounts(before, " s")}, then ${amounts(after, " s")}`}
              </Text>
            </View>
          </View>
        );
      })}
      <View style={styles.change}>
        {made ? (
          <Did
            text={made.text}
            label="Undo"
            busy={p.review.busy}
            onUndo={() => void p.review.undo("lighter")}
          />
        ) : (
          <>
            <Text style={[styles.text, { color: colors.ink }]}>
              {`${name} can have ${counted(sets, "set")} in place of ${of}, only next time.`}
            </Text>
            <Button
              kind="main"
              label={`Make ${name} lighter`}
              disabled={p.review.busy}
              onPress={() => void p.review.makeLighter(p.found)}
            />
          </>
        )}
      </View>
    </>
  );
}

/** What a tap did. Undo stands at the end, away from where the finger was. */
function Did(p: { text: string; label: string; busy: boolean; onUndo: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.did}>
      <Icon name="check" size={18} color={colors.green} />
      <Text style={[styles.text, styles.didText, { color: colors.ink }]}>{p.text}</Text>
      <Press
        label={p.label}
        onPress={p.onUndo}
        disabled={p.busy}
        style={{ ...styles.undo, backgroundColor: colors.soft }}
      >
        <Text style={[styles.text, { color: colors.ink }]}>Undo</Text>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    marginBottom: 20,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  change: { gap: 12, paddingTop: 14, paddingBottom: 18, borderBottomWidth: 1 },
  exercise: { flexDirection: "row", alignItems: "center", gap: 12 },
  down: { minHeight: 72, paddingVertical: 9, borderBottomWidth: 1 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  did: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  didText: { flex: 1, minWidth: 180 },
  undo: {
    minHeight: 48,
    justifyContent: "center",
    marginLeft: "auto",
    paddingHorizontal: 16,
    borderRadius: SIZE.buttonRadius,
  },
});
