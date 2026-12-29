/** Your plan and the ready-made plans, and one ready-made plan before it is used. */
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MUSCLE_NAME } from "../catalog/labels";
import { byId, type Muscle } from "../catalog/types";
import { hardDaysInARow } from "../core/better";
import { momentOf, NO_BODY, type Body } from "../core/body";
import { dayPlan } from "../core/dayPlan";
import { isPool, type Routine, routineExercise } from "../core/routineTypes";
import { missingMuscles, plannedWeek, type Plan } from "../core/week";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { READY_PLANS, type ReadyPlan } from "../services/planTypes";
import { TRACKED } from "../services/remindersTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Stepper } from "../ui/Stepper";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";
import { counted, Still } from "./BuilderRow";
import { useTaps } from "./ChangeSheets";
import { liftsToAsk, StartWeights } from "./StartWeights";
import { TwoDays } from "./TwoDays";
import { newUuid } from "../newUuid";
import { ReadyRow } from "./ReadyRow";
import { StartSheets, useStart } from "./TrainWorkout";
import { useBody } from "./useBody";
import { setsText } from "./YourPlan";

const PLACES = { Gym: "gym", Home: "home" } as const;
const LEVEL = { beginner: "Beginner", trained: "Some experience" };
/** The sets a week that each watched muscle should get. */
const MIN_SETS = 4;

type Navigation = NativeStackNavigationProp<LiftingStackParamList>;
const daysText = (days: number) => `${counted(days, "day")} a week`;
const listed = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join();
const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

export function Plans() {
  const { params } = useRoute<RouteProp<LiftingStackParamList, "Plans">>();
  const ready = READY_PLANS.find(({ id }) => id === params?.id);
  return ready ? <OnePlan ready={ready} /> : <AllPlans />;
}

function AllPlans() {
  const { plan: plans, routines, swims } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const insets = useSafeAreaInsets();
  const [yours, setYours] = useState<{ plan: Plan; routines: Routine[] } | null>(null);

  // An Undo in a toast can change the plan while this screen is open
  useEffect(() => {
    let last = 0;
    const update = () => {
      const now = ++last;
      Promise.all([plans.read(), routines.list(), swims.settings()]).then(
        ([plan, saved, { on }]) => {
          if (now !== last) return;
          const isUsed = plan?.order.some((id) => saved.some((each) => each.id === id));
          // Without swimming its routines show nowhere
          const shown = on ? saved : saved.filter((each) => !isPool(each));
          setYours(plan && isUsed ? { plan, routines: shown } : null);
        },
        (error: unknown) => failed("read your plan", error),
      );
    };
    update();
    const stops = [plans.onChange(update), routines.onChange(update)];
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
    };
  }, [plans, routines, swims]);

  const setDays = (daysPerWeek: number) => {
    if (!yours) return;
    const plan = { ...yours.plan, daysPerWeek };
    setYours({ ...yours, plan });
    plans.write(plan).catch((error: unknown) => {
      failed("save the days", error);
      show("The days couldn’t be saved. Try again.");
    });
  };
  const days = yours?.plan.daysPerWeek ?? 0;

  return (
    <Screen>
      <BackBar title={yours ? "Your plan" : "Ready-made plans"} onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={[styles.inside, { paddingBottom: 24 + insets.bottom }]}>
        {yours && (
          <>
            {yours.plan.mode === "in-order" && (
              <Stepper
                label="Days a week"
                value={`${days}`}
                onLess={days > 1 ? () => setDays(days - 1) : null}
                onMore={days < 7 ? () => setDays(days + 1) : null}
              />
            )}
            <TwoDays days={hardDaysInARow(yours.plan, yours.routines)} />
            <Exercises
              routines={yours.plan.order.flatMap(
                (id) => yours.routines.find((each) => each.id === id) ?? [],
              )}
            />
            <WeekSets plan={yours.plan} routines={yours.routines} />
            <Heading text="Ready-made plans" />
          </>
        )}
        <ReadyPlanList />
      </ScrollView>
    </Screen>
  );
}

/** The ready-made plans of lifting, for the gym or for home. */
export function ReadyPlanList() {
  const navigation = useNavigation<Navigation>();
  const [place, setPlace] = useState<keyof typeof PLACES>("Gym");
  const { wait, isTooSoon } = useTaps();
  return (
    <View>
      <Tabs names={Object.keys(PLACES) as (keyof typeof PLACES)[]} open={place} onOpen={setPlace} />
      {READY_PLANS.filter((each) => each.place === PLACES[place]).map((each) => {
        const first = byId(each.routines[0]!.exercises[0]!.id)!;
        return (
          <ReadyRow
            key={each.id}
            name={each.name}
            line={`${daysText(each.daysPerWeek)}, ${LEVEL[each.level].toLowerCase()}`}
            picture={<Still catalogId={first.id} name={first.name} />}
            onPress={() => {
              // A second quick tap would open it twice
              if (isTooSoon()) return;
              wait();
              navigation.push("Plans", { id: each.id });
            }}
          />
        );
      })}
    </View>
  );
}

/** The routines of a ready-made plan as they would be, with their names as ids. */
const routinesOf = (ready: ReadyPlan) =>
  ready.routines.map((routine) => ({
    id: routine.name,
    name: routine.name,
    folder: null,
    sport: "lift" as const,
    exercises: routine.exercises.map(({ id, program, ...reps }) => ({
      ...routineExercise(byId(id)!),
      ...reps,
      program,
    })),
  }));

/** What the open injuries leave out of these routines, by name. */
function leftOutOf(routines: Routine[], body: Body, today: string): string[] {
  const injured = { ...NO_BODY, injuries: body.injuries };
  const names = routines.flatMap((routine) => {
    if (routine.sport !== "lift") return [];
    const { items } = dayPlan(routine, injured, today, {}, []);
    return routine.exercises.filter((_, i) => items[i]?.kind === "out").map(({ name }) => name);
  });
  return [...new Set(names)];
}

function OnePlan({ ready }: { ready: ReadyPlan }) {
  const { colors } = useTheme();
  const { plan: plans } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const insets = useSafeAreaInsets();
  const body = useBody();
  const busy = useRef(false);
  const today = momentOf(new Date()).day;
  const routines = useMemo(() => routinesOf(ready), [ready]);
  const { daysPerWeek, mode } = ready;
  const order = routines.map(({ id }) => id);
  const out = body ? leftOutOf(routines, body, today) : [];
  const lifts = useMemo(() => liftsToAsk(routines), [routines]);
  const [asking, setAsking] = useState(false);
  const starting = useStart();
  /** The first routine of the plan, today. Nothing is saved. */
  const startToday = () => {
    const [first] = routines;
    if (first) void starting.start({ ...first, id: newUuid() });
  };

  const use = async (bestFiveKg?: Record<string, number>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { undo } = await plans.use(ready, today, bestFiveKg);
      navigation.popTo("Tabs");
      show(`${ready.name} is your plan now.`, {
        undo: () =>
          void undo().then(
            (isBack) => {
              if (!isBack) show("You changed this plan, so it stays.");
            },
            (error: unknown) => {
              failed("bring the old plan back", error);
              show("Your old plan couldn’t be brought back.");
            },
          ),
      });
    } catch (error) {
      busy.current = false;
      failed("use the plan", error);
      show("The plan couldn’t be saved. Try again.");
    }
  };

  return (
    <Screen>
      <BackBar title={ready.name} onBack={navigation.goBack} />
      <ScrollView contentContainerStyle={styles.inside}>
        <Text style={[styles.text, { color: colors.ink2 }]}>{daysText(daysPerWeek)}</Text>
        {ready.note !== "" && (
          <Text style={[styles.text, { color: colors.ink }]}>{ready.note}</Text>
        )}
        {out.length > 0 && (
          <Text style={[styles.text, { color: colors.redInk }]}>
            While you are injured, we leave out {listed(out)}.
          </Text>
        )}
        <Exercises routines={routines} />
        <WeekSets
          plan={{ start: today, order, daysPerWeek, mode, weekday: {} }}
          routines={routines}
        />
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: 12 + insets.bottom }]}>
        <Button
          kind="soft"
          label="Use this plan"
          onPress={() => (lifts.length ? setAsking(true) : void use())}
        />
        <Button kind="main" label="Start" onPress={startToday} />
      </View>
      {lifts.length > 0 && (
        <StartWeights
          open={asking}
          lifts={lifts}
          button="Use this plan"
          onClose={() => setAsking(false)}
          onUse={(best) => void use(best)}
        />
      )}
      <StartSheets starting={starting} onOther={() => navigation.popTo("Ready")} />
    </Screen>
  );
}

/** Each routine of a plan with its exercises. A swim has parts, and stays out. */
function Exercises({ routines }: { routines: Routine[] }) {
  const { colors } = useTheme();
  return routines.map((routine) =>
    routine.sport !== "lift" ? null : (
      <View key={routine.id}>
        <Heading text={routine.name} />
        {routine.exercises.map((exercise, i) => (
          <View key={i} style={[styles.row, { borderColor: colors.line }]}>
            <Still catalogId={exercise.catalogId} name={exercise.name} />
            <Text style={[styles.text, styles.grow, { color: colors.ink }]}>{exercise.name}</Text>
            <Text style={[styles.sub, { color: colors.ink2 }]}>{setsText(exercise)}</Text>
          </View>
        ))}
      </View>
    ),
  );
}

/** The counted sets of an average week, and the muscles that get too few. */
function WeekSets({ plan, routines }: { plan: Plan; routines: Routine[] }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { reminders } = useServices();
  const [watched, setWatched] = useState<readonly Muscle[]>(TRACKED);
  useFocusEffect(
    useCallback(() => {
      reminders.read().then(
        (saved) => setWatched(saved.watched),
        (error: unknown) => addLog(`[Lifting] Could not read the muscles: ${error}`, "ERROR"),
      );
    }, [reminders]),
  );
  const week = plannedWeek(plan, routines);
  const missing = missingMuscles(plan, routines, [...watched], MIN_SETS);
  const levels = Object.fromEntries(
    watched.map((muscle) => [muscle, missing.includes(muscle) ? "little" : "some"]),
  ) as BodyLevels;
  const names = missing.map((muscle) => MUSCLE_NAME[muscle].toLowerCase());
  return (
    <View style={styles.week}>
      <Heading text="Sets a week" />
      {/* The list under it says the same. */}
      <View importantForAccessibility="no-hide-descendants" style={styles.body}>
        <BodyMap levels={levels} />
      </View>
      <View style={styles.muscles}>
        {watched.map((muscle) => {
          const sets = week[muscle] ?? 0;
          const isLow = missing.includes(muscle);
          const color = isLow ? colors.ink2 : colors.ink;
          return (
            <View
              key={muscle}
              accessible
              accessibilityLabel={`${MUSCLE_NAME[muscle]}, ${counted(sets, "set")}`}
              style={[styles.muscle, fontScale > 1.3 && styles.wide]}
            >
              <Text style={[styles.sub, styles.grow, { color }]}>{MUSCLE_NAME[muscle]}</Text>
              <Text style={[styles.sub, isLow && styles.bold, { color }]}>{sets}</Text>
            </View>
          );
        })}
      </View>
      {names.length > 0 && (
        <Text style={[styles.text, { color: colors.ink2 }]}>
          Fewer than {MIN_SETS} sets a week: {names.join(", ")}.
        </Text>
      )}
    </View>
  );
}

function Heading({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  inside: { paddingHorizontal: SIZE.gutter, paddingBottom: 24, gap: 10 },
  grow: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  bold: { fontFamily: FONT.bold },
  heading: { marginTop: 12, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  week: { gap: 8 },
  body: { width: "100%", maxWidth: 280, alignSelf: "center" },
  muscles: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 2 },
  muscle: { flexDirection: "row", gap: 8, width: "47%" },
  wide: { width: "100%" },
  foot: { paddingHorizontal: SIZE.gutter, paddingTop: 12, gap: 8 },
});
