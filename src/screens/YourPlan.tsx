/** Your plan on Train: the workout that comes next, and the way to change the plan. */
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { dayPlan } from "../core/dayPlan";
import { isPool, type PoolRoutine, type Routine, type RoutineExercise } from "../core/routineTypes";
import { doseText } from "../core/swim";
import type { DayItem } from "../core/targetTypes";
import { nextRoutine, type Plan } from "../core/week";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { aboutMinutes } from "./BuilderVolume";
import { placeOf, planOf, sizeText } from "./poolWords";
import { useBody } from "./useBody";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TODAY_SAYS: Partial<Record<DayItem["kind"], string>> = { out: "Not today", light: "Lighter" };

/** "3 × 8–12", and seconds with "s". */
export function setsText({ sets, repsMin, repsMax, timed }: RoutineExercise): string {
  const reps = repsMin === repsMax ? `${repsMin}` : `${repsMin}–${repsMax}`;
  return `${sets} × ${reps}${timed ? " s" : ""}`;
}

type Row = { name: string; text: string };
type Lift = Extract<Routine, { sport: "lift" }>;
/** A swim is read with today's rules at once. A lift is worked out from the body when drawn. */
type Next = { title: string } & (
  { routine: Lift } | { routine: PoolRoutine; size: string; rows: Row[] }
);
type Read = { line: string; next: Next | null };

function planLine(plan: Plan, routines: Routine[]): string {
  const names = plan.order.flatMap((id) => routines.find((each) => each.id === id)?.name ?? []);
  if (!names.length) return "";
  const days = `${plan.daysPerWeek} ${plan.daysPerWeek === 1 ? "day" : "days"} a week`;
  return `${names.join(", ")} ${plan.mode === "fixed" ? "on fixed days" : `in order, ${days}`}`;
}

export function YourPlan() {
  const { colors } = useTheme();
  const { plan: plans, routines, swims } = useServices();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const body = useBody();
  const [read, setRead] = useState<Read | null>(null);
  const today = momentOf(new Date()).day;

  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const readAll = async (): Promise<Read> => {
      const [plan, all, choice, { on }] = await Promise.all([
        plans.read(),
        routines.list(),
        plans.choice(today),
        swims.settings(),
      ]);
      // With swimming off, a pool routine is as if it weren't there
      const saved = on ? all : all.filter(({ sport }) => sport === "lift");
      if (!plan) return { line: "", next: null };
      // A fixed day that is done today counts even when the plan starts later
      const history = await plans.done(plan.start < today ? plan.start : today);
      const found = nextRoutine(plan, history, today, choice, saved);
      const routine = saved.find(({ id }) => id === found?.routineId);
      let next: Next | null = null;
      if (found && routine) {
        const { weekday } = found;
        const isToday = weekday === new Date(`${today}T00:00:00Z`).getUTCDay();
        const when = weekday === null ? "next" : isToday ? "today" : `on ${DAYS[weekday]}`;
        const title = `${routine.name} is ${when}`;
        next = isPool(routine) ? { title, routine, ...(await swim(routine)) } : { title, routine };
      }
      return { line: planLine(plan, saved), next };
    };
    const swim = async (routine: PoolRoutine) => {
      const [{ pace }, shown] = await Promise.all([
        swims.swimmer(today),
        swims.show(planOf(routine.parts, placeOf(routine)), today),
      ]);
      // A part that is swum together with an earlier one has no line of its own
      const rows = shown
        .filter(({ now, joined }) => now || joined === null)
        .map(({ name, now }) => ({ name, text: now ? doseText(now) : "Not today" }));
      return { size: sizeText(shown, pace), rows };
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
  }, [focused, plans, routines, swims, today]);

  // Without a plan, the way to the ready-made ones is in New routine
  if (!read?.line) return null;
  const { line, next } = read;
  return (
    <View style={styles.all}>
      {next && "rows" in next && (
        <NextWorkout
          title={next.title}
          size={next.size}
          rows={next.rows}
          onPress={() =>
            navigation.navigate("PoolRoutine", {
              routineId: next.routine.id,
              sport: next.routine.sport,
            })
          }
        />
      )}
      {next && !("rows" in next) && body && (
        <NextWorkout
          title={next.title}
          size={aboutMinutes(next.routine.exercises)}
          rows={liftRows(next.routine, dayPlan(next.routine, body, today, {}, []).items)}
          onPress={() => navigation.navigate("Builder", { routineId: next.routine.id })}
        />
      )}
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

function NextWorkout(p: { title: string; size: string; rows: Row[]; onPress: () => void }) {
  const { colors } = useTheme();
  const { title, size, rows } = p;
  return (
    <Press
      label={[title, size, ...rows.map(({ name, text }) => `${name} ${text}`)].join(", ")}
      onPress={p.onPress}
      scale={0.98}
      style={{ ...styles.card, backgroundColor: colors.soft }}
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
  );
}

const styles = StyleSheet.create({
  all: { gap: 8, marginBottom: 20 },
  grow: { flex: 1 },
  card: { padding: 16, gap: 4, borderRadius: SIZE.buttonRadius },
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
