/** Your plan on Train: the workout that comes next, and the way to change the plan. */
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { waitText } from "../core/poolReady";
import { isPool, type PoolRoutine, type Routine, type RoutineExercise } from "../core/routineTypes";
import { doseText } from "../core/swim";
import type { Change, DayItem } from "../core/targetTypes";
import type { Plan } from "../core/week";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import type { DayView } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { aboutMinutes } from "./BuilderVolume";
import { ChangedToday } from "./ChangedToday";
import { KeptButtons } from "./KeptButtons";
import { needsBall, NoBall } from "./PoolPlans";
import { placeOf, planOf, sizeText } from "./poolWords";
import { upNext } from "./upNext";
import { keptKeys, stampOf, type useKept } from "./useKept";
import { LIGHTER } from "./painWords";

const TODAY_SAYS: Partial<Record<DayItem["kind"], string>> = { out: "Not today", light: "Lighter" };

/** "3 × 8–12", and seconds with "s". */
export function setsText({ sets, repsMin, repsMax, timed }: RoutineExercise): string {
  const reps = repsMin === repsMax ? `${repsMin}` : `${repsMin}–${repsMax}`;
  return `${sets} × ${reps}${timed ? " s" : ""}`;
}

type Row = { name: string; text: string };
type Lift = Extract<Routine, { sport: "lift" }>;
/** `planned` is today before Do as planned, and `view` with it. */
type Next = { title: string } & (
  | { routine: Lift; planned: DayView; view: DayView; stamp: string; canKeep: string[] }
  | { routine: PoolRoutine; size: string; rows: Row[]; changes: Change[] }
);
type Read = { line: string; next: Next | null };

function planLine(plan: Plan, routines: Routine[]): string {
  const names = plan.order.flatMap((id) => routines.find((each) => each.id === id)?.name ?? []);
  if (!names.length) return "";
  const days = `${plan.daysPerWeek} ${plan.daysPerWeek === 1 ? "day" : "days"} a week`;
  return `${names.join(", ")} ${plan.mode === "fixed" ? "on fixed days" : `in order, ${days}`}`;
}

/**
 * `onDay` tells that today’s swim has changed. `startFor` gives what Start on the row of a routine
 * does, so the card starts the same.
 */
export function YourPlan(p: {
  onDay: () => void;
  asPlanned: ReturnType<typeof useKept>;
  startFor: (routineId: string) => (() => void) | undefined;
}) {
  const { onDay, startFor } = p;
  const { kept, keep } = p.asPlanned;
  const { colors } = useTheme();
  const services = useServices();
  const { plan: plans, routines, swims, workout, body } = services;
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const [read, setRead] = useState<Read | null>(null);
  const today = momentOf(new Date()).day;
  const [again, setAgain] = useState(0);
  const [listing, setListing] = useState(false);

  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const readAll = async (): Promise<Read> => {
      const found = await upNext(services, today);
      if (!found) return { line: "", next: null };
      const { plan, saved } = found;
      let next: Next | null = null;
      if (found.next) {
        const { routine, title } = found.next;
        next = isPool(routine)
          ? { title, routine, ...(await swim(routine)) }
          : { title, routine, ...(await liftToday(routine)) };
      }
      return { line: planLine(plan, saved), next };
    };
    const liftToday = async (routine: Lift) => {
      const [planned, now] = await Promise.all([
        workout.prepare(routine, today, []),
        body.read(today),
      ]);
      const stamp = stampOf(now);
      const keys = keptKeys(kept[routine.id], planned.changes, stamp);
      const view = keys.length ? await workout.prepare(routine, today, keys) : planned;
      // A pain from the last workout stays also as planned, so it gets no button
      const all = planned.changes.map(({ key }) => key);
      const full = all.length ? await workout.prepare(routine, today, all) : planned;
      const canKeep = planned.changes
        .filter(({ key, why }) => !full.changes.some((c) => c.key === key && c.why === why))
        .map(({ key }) => key);
      return { planned, view, stamp, canKeep };
    };
    const swim = async (routine: PoolRoutine) => {
      const [{ pace, body, comeback }, shown] = await Promise.all([
        swims.swimmer(today),
        swims.show(planOf(routine.parts, placeOf(routine)), today),
      ]);
      const wait = waitText(routine, body, comeback);
      if (wait) return { size: wait, rows: [], changes: [] };
      // A part that is swum together with an earlier one has no line of its own
      const rows = shown
        .filter(({ now, joined }) => now || joined === null)
        .map(({ name, now }) => ({ name, text: now ? doseText(now) : "Not today" }));
      const changes = shown.flatMap((row, i): Change[] => {
        if (!row.why) return [];
        const kind = !row.now && row.joined === null ? "out" : "light";
        return [{ key: String(i), name: row.name, kind, why: row.why }];
      });
      return { size: sizeText(shown, pace), rows, changes };
    };
    const update = () => {
      const now = ++last;
      readAll().then(
        (all) => {
          if (now === last) setRead(all);
        },
        (error: unknown) => addLog(`[Lifting] Could not read your plan: ${error}`, "ERROR"),
      );
    };
    update();
    const stops = [routines.onChange(update), plans.onChange(update)];
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
    };
  }, [focused, services, plans, routines, swims, workout, body, today, again, kept]);

  // Without a plan, the way to the ready-made ones is in New routine
  if (!read?.line) return null;
  const { line, next } = read;
  const lift = next && "view" in next ? next : null;
  const changes = next && ("view" in next ? next.planned.changes : next.changes);
  const isKept = (change: Change) =>
    !!lift && keptKeys(kept[lift.routine.id], [change], lift.stamp).length > 0;
  // Weights that only stay the same aren't lighter, and the note at the exercise says it
  const isLighter = (lift ? lift.view.changes : changes)?.some(({ kind }) => kind !== "hold");
  const listLabel = isLighter ? "Lighter today" : changes?.some(isKept) ? "As planned today" : null;
  return (
    <View style={styles.all}>
      {next && "rows" in next && (
        <NextWorkout
          title={next.title}
          size={next.size}
          rows={next.rows}
          onStart={startFor(next.routine.id)}
          onPress={() =>
            navigation.navigate("PoolRoutine", {
              routineId: next.routine.id,
              sport: next.routine.sport,
            })
          }
        />
      )}
      {next && "rows" in next && needsBall(next.routine) && (
        <NoBall
          changed={() => {
            setAgain((n) => n + 1);
            onDay();
          }}
        />
      )}
      {lift && (
        <NextWorkout
          title={lift.title}
          size={aboutMinutes(lift.routine.exercises)}
          rows={liftRows(lift.routine, lift.view.items)}
          onStart={startFor(lift.routine.id)}
          onPress={() => navigation.navigate("Builder", { routineId: lift.routine.id })}
        />
      )}
      {listLabel && <Button kind="soft" label={listLabel} onPress={() => setListing(true)} />}
      <ChangedToday
        open={listing && !!changes?.length}
        onClose={() => setListing(false)}
        changes={changes ?? []}
        items={lift?.planned.items ?? []}
        {...(lift && {
          line: (change: Change) => {
            if (!isKept(change)) return undefined;
            const still = lift.view.changes.find(({ key }) => key === change.key);
            if (still?.kind === "light") return LIGHTER;
            return still?.why ?? "As planned today.";
          },
          under: (change: Change) =>
            lift.canKeep.includes(change.key) && (
              <KeptButtons
                isKept={isKept(change)}
                ask={lift.planned.items.find(({ key }) => key === change.key)?.ask ?? null}
                onKeep={(on) => keep(lift.routine.id, change, lift.stamp, on)}
              />
            ),
        })}
      />
      <Press
        label={`Your plan, ${line}`}
        onPress={() => navigation.navigate("Plans")}
        style={{ ...styles.row, borderColor: colors.line }}
      >
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>Your plan</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{line}</Text>
        </View>
        <Icon name="chevron-right" />
      </Press>
    </View>
  );
}

const liftRows = (routine: Lift, items: DayItem[]): Row[] =>
  routine.exercises.map((exercise, i) => {
    const kind = items[i]?.kind ?? "planned";
    return { name: exercise.name, text: TODAY_SAYS[kind] ?? setsText(exercise) };
  });

function NextWorkout(p: {
  title: string;
  size: string;
  rows: Row[];
  onPress: () => void;
  onStart: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const { title, size, rows } = p;
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Press
        label={[title, size, ...rows.map(({ name, text }) => `${name} ${text}`)].join(", ")}
        onPress={p.onPress}
        scale={0.98}
        style={styles.about}
      >
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {title}
        </Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{size}</Text>
        {rows.map(({ name, text }, i) => (
          <View key={i} style={styles.exercise}>
            <Text style={[styles.text, styles.grow, { color: colors.ink }]}>{name}</Text>
            <Text style={[styles.sub, { color: colors.ink2 }]}>{text}</Text>
          </View>
        ))}
      </Press>
      {p.onStart && <Button kind="main" label="Start" onPress={p.onStart} />}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 8, marginBottom: 20 },
  grow: { flex: 1 },
  card: { padding: 16, gap: 12, borderRadius: SIZE.buttonRadius },
  about: { gap: 4 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  exercise: { flexDirection: "row", gap: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
