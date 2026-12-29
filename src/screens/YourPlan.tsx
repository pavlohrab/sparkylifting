/** Your plan on Train: the workout that comes next, and the way to change the plan. */
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { StartWhat } from "../cardio/services/types";
import { CardioSheet } from "../cardio/screens/Detail";
import { isHelp } from "../core/assisted";
import { momentOf } from "../core/body";
import { isWeightMissing } from "../core/painCap";
import { waitText } from "../core/poolReady";
import { groups } from "../core/poolRows";
import {
  type AnyRoutine,
  type CardioRoutine,
  isPool,
  noteFor,
  type PoolRoutine,
  type Routine,
  type RoutineExercise,
} from "../core/routineTypes";
import { doseText } from "../core/swim";
import { swimSize } from "../core/swimNow";
import type { Change, TargetView } from "../core/targetTypes";
import type { Plan } from "../core/week";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { isEmptyName } from "../services/exercisesTypes";
import { useServices } from "../services/types";
import type { DayView } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { aboutMinutes } from "./BuilderVolume";
import { cardioAgain } from "./cardioAgain";
import { readCardio } from "./cardioEntries";
import { MACHINES } from "./cardioNames";
import { ChangedToday } from "./ChangedToday";
import { KeptButtons } from "./KeptButtons";
import { needsBall, NoBall } from "./PoolPlans";
import { Hero, HERO_HEIGHT, type HeroRow } from "./Hero";
import type { HeroArt } from "./HeroArt";
import { type Last, lastWorkouts } from "./lastWorkout";
import { WorkoutSheet } from "./WorkoutSheet";
import { drawingOf, placeOf, planOf, sizeText } from "./poolWords";
import { upNext } from "./upNext";
import { useCardioRun } from "./useCardioRun";
import { keptKeys, stampOf, type useKept } from "./useKept";
import { useRunning } from "./useRunning";
import { LIGHTER } from "./painWords";
import type { Entry } from "./TrainRow";

/** "3 × 8–12", and seconds with "s". */
export function setsText({ sets, repsMin, repsMax, timed }: RoutineExercise): string {
  const reps = repsMin === repsMax ? `${repsMin}` : `${repsMin}–${repsMax}`;
  return `${sets} × ${reps}${timed ? " s" : ""}`;
}

type Lift = Extract<Routine, { sport: "lift" }>;
/** `planned` is today before Do as planned, and `view` with it. */
type Next = { title: string; again?: Again } & (
  | { routine: Lift; planned: DayView; view: DayView; stamp: string; canKeep: string[] }
  | {
      routine: PoolRoutine | CardioRoutine;
      size: string;
      rows: HeroRow[];
      art: HeroArt | null;
      changes: Change[];
      /** Why cardio is easier or another one than last time. */
      why?: string | undefined;
    }
);
/** The last workout, offered again where no plan says what comes. */
type Again = {
  when: string;
  done: { workout: WorkoutRecord } | { cardio: string };
  /** What starts cardio, which has no routine. Not there when it can't be started. */
  cardio?: { what: StartWhat; name: string } | undefined;
};
type Read = { line: string; next: Next | null };

function planLine(plan: Plan, routines: Routine[]): string {
  const names = plan.order.flatMap((id) => routines.find((each) => each.id === id)?.name ?? []);
  if (!names.length) return "";
  const days = `${plan.daysPerWeek} ${plan.daysPerWeek === 1 ? "day" : "days"} a week`;
  return `${names.join(", ")} ${plan.mode === "fixed" ? "on fixed days" : `in order, ${days}`}`;
}

/**
 * `onDay` tells that today’s swim or a workout has changed. `startFor` gives what Start on the row
 * of a routine does, so the card starts the same.
 */
export function YourPlan(p: {
  onDay: () => void;
  /** Counts the changes that were made above the card. */
  day: number;
  asPlanned: ReturnType<typeof useKept>;
  startFor: (routine: AnyRoutine) => (() => void) | undefined;
  startCardio: (what: StartWhat, name: string) => void;
  /** Whether there is a workout to offer, each time it is read. */
  onOffer: (has: boolean) => void;
}) {
  const { onDay, startFor, startCardio, onOffer } = p;
  const { kept, keep } = p.asPlanned;
  const { colors } = useTheme();
  const services = useServices();
  const { plan: plans, routines, cardioRoutines, cardio, swims, workout, body } = services;
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const { height } = useWindowDimensions();
  const [read, setRead] = useState<Read | null>(null);
  const today = momentOf(new Date()).day;
  const [again, setAgain] = useState(0);
  const [listing, setListing] = useState(false);
  const [opened, setOpened] = useState<Again["done"] | null>(null);
  // While a workout runs, no card says what is next
  const running = useRunning();
  const cardioRun = useCardioRun(false);
  const isRunning = !!running || !!cardioRun;

  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const readAll = async (): Promise<Read> => {
      const found = await upNext(services, today);
      const line = found ? planLine(found.plan, found.saved) : "";
      const next = found?.next
        ? await readToday(found.next.routine, found.next.title)
        : ((await longestAgo()) ?? (await doAgain()));
      return { line, next };
    };
    const readToday = async (routine: Routine, title: string): Promise<Next> =>
      isPool(routine)
        ? { title, routine, ...(await swim(routine)) }
        : { title, routine, ...(await liftToday(routine)) };
    /** The first that can be started today. When none can, the first one says why. */
    const firstToStart = async (reads: (() => Promise<Next | null>)[]): Promise<Next | null> => {
      let first: Next | null = null;
      for (const read of reads) {
        const next = await read();
        if (next && canStart(next)) return next;
        first ??= next;
      }
      return first;
    };
    /** Without a routine: the newest workout that can be started again. */
    const doAgain = async (): Promise<Next | null> => {
      const { on } = await swims.settings();
      const found = await lastWorkouts(services, today);
      return firstToStart(
        found
          .filter((last) => last.sport === "cardio" || on || !isPool(last.routine))
          .map((last) => () => readAgain(last)),
      );
    };
    const readAgain = async (last: Last): Promise<Next | null> => {
      if (last.sport === "cardio") return readCardioAgain(last);
      const { workout: done, routine, when } = last;
      const name = isEmptyName(routine.name) ? "New routine" : routine.name;
      const next = await readToday(routine, name);
      return { ...next, again: { when, done: { workout: done } } };
    };
    const readCardioAgain = async ({ record, when }: Extract<Last, { sport: "cardio" }>) => {
      const found = await cardioAgain(services, record, today);
      if (!found) return null;
      const { title, machine, line, what } = found;
      const { uid: id, name } = record;
      const about = { id, name, folder: null, workout: null };
      const next: Next = {
        ...{ title, size: line || when, rows: [], changes: [] },
        routine: { ...about, sport: "cardio", machine: machine as CardioRoutine["machine"] },
        art: { kind: "lift", catalogId: MACHINES[machine].catalogId, kg: 0 },
        again: {
          when: line || when,
          done: { cardio: id },
          cardio: what ? { what, name: title } : undefined,
        },
      };
      return next;
    };
    /**
     * Without a plan: of the saved routines that can be started today, the one that was done the
     * longest ago, or never.
     */
    const longestAgo = async (): Promise<Next | null> => {
      const [all, done, { on }, rows, ran] = await Promise.all([
        routines.list(),
        plans.done("2000-01-01"),
        swims.settings(),
        readCardio(services),
        cardio.list(),
      ]);
      // A cardio workout keeps the name of its routine and not the id
      const last = ({ id, name, sport }: AnyRoutine) =>
        (sport === "cardio"
          ? ran.filter((one) => one.name === name)
          : done.filter((one) => one.routineId === id)
        ).reduce((day, { date }) => (date > day ? date : day), "");
      const lifts = all
        .filter((each) => (isPool(each) ? on && each.parts.length : each.exercises.length))
        .map((routine) => ({
          routine: routine as AnyRoutine,
          read: () => readToday(routine, isEmptyName(routine.name) ? "New routine" : routine.name),
        }));
      const machines = rows.flatMap((row) =>
        "shows" in row && row.isSaved && !row.waits
          ? [{ routine: row.routine as AnyRoutine, read: async () => cardioToday(row) }]
          : [],
      );
      const sorted = [...lifts, ...machines].sort((a, b) =>
        last(a.routine).localeCompare(last(b.routine)),
      );
      return firstToStart(sorted.map(({ read }) => read));
    };
    const cardioToday = (row: Extract<Entry, { shows: string }>): Next => {
      const { catalogId } = MACHINES[row.routine.machine];
      const art: HeroArt = { kind: "lift", catalogId, kg: 0 };
      const { name: title, routine, size, line, why } = row;
      return { title, routine, size, rows: [], art, changes: [], why: line || why };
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
      const [swimmer, shown] = await Promise.all([
        swims.swimmer(today),
        swims.show(planOf(routine.parts, placeOf(routine)), today),
      ]);
      const { pace, body, comeback } = swimmer;
      const drawing = drawingOf(shown, swimmer, placeOf(routine));
      // Sets that differ are said as they are, unless today is lighter
      const own = shown.map((row, i) => {
        const isSame = JSON.stringify(row.now) === JSON.stringify(routine.parts[i]);
        const sets = isSame && row.now ? routine.rows?.[i]?.rows : undefined;
        return sets?.map((set) => ({ ...row, now: { ...row.now!, ...set, repeats: 1 } }));
      });
      const swumRows = shown.flatMap((row, i) => own[i] ?? [row]);
      const { meters } = swimSize(swumRows, pace);
      const art: HeroArt | null = drawing && { kind: "pool", drawing, meters };
      const wait = waitText(routine, body, comeback);
      if (wait) return { size: wait, rows: [], art, changes: [] };
      // A part that is swum together with an earlier one has no line of its own
      const rows = shown.flatMap(({ name, now, joined }, i) => {
        if (!now) return joined === null ? [{ name, text: "Not today" }] : [];
        const sets = own[i]?.map(({ now: part }, at) => ({ at, done: false, own: [], part }));
        const text = sets ? groups(sets).map(doseText).join("; ") : doseText(now);
        return [{ name, text }];
      });
      const changes = shown.flatMap((row, i): Change[] => {
        if (!row.why) return [];
        const kind = !row.now && row.joined === null ? "out" : "light";
        return [{ key: String(i), name: row.name, kind, why: row.why }];
      });
      return { size: sizeText(swumRows, pace), rows, art, changes };
    };
    const update = () => {
      const now = ++last;
      readAll().then(
        (all) => {
          if (now === last) setRead(all);
        },
        (error: unknown) => {
          addLog(`[Lifting] Could not read your plan: ${error}`, "ERROR");
          // Gives the held place back, and what stood there before stays
          if (now === last) setRead((old) => old ?? { line: "", next: null });
        },
      );
    };
    update();
    const stops = [routines, cardioRoutines, plans].map((each) => each.onChange(update));
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
    };
  }, [
    focused,
    services,
    plans,
    routines,
    cardioRoutines,
    cardio,
    swims,
    workout,
    body,
    today,
    again,
    p.day,
    kept,
  ]);

  useEffect(() => {
    if (read) onOffer(!!read.next);
  }, [read, onOffer]);

  // How high the card gets isn't known yet, so what is below comes into view only after it
  if (!read) {
    return (
      <View style={{ minHeight: height }}>
        <View testID="held" style={[styles.held, { backgroundColor: colors.now }]} />
      </View>
    );
  }
  const { line, next } = read;
  const lift = next && "view" in next ? next : null;
  const redo = next?.again;
  const go = redo ? "Do it again" : undefined;
  const startOfCard = (routine: Routine | CardioRoutine) =>
    routine.sport === "cardio" && redo
      ? redo.cardio && (() => startCardio(redo.cardio!.what, redo.cardio!.name))
      : startFor(routine);
  const changed = () => {
    setAgain((n) => n + 1);
    onDay();
  };
  const changes = next && ("view" in next ? next.planned.changes : next.changes);
  const isKept = (change: Change) =>
    !!lift && keptKeys(kept[lift.routine.id], [change], lift.stamp).length > 0;
  // Weights that only stay the same aren't lighter, and the note at the exercise says it
  const isLighter = (lift ? lift.view.changes : changes)?.some(({ kind }) => kind !== "hold");
  const listLabel = isLighter ? "Lighter today" : changes?.some(isKept) ? "As planned today" : null;
  const lighter = listLabel && (
    <Button kind="quiet" label={listLabel} onPress={() => setListing(true)} />
  );
  return (
    <View style={next && !isRunning ? styles.all : undefined}>
      {!isRunning && next && "rows" in next && (
        <Hero
          title={next.title}
          plain={!redo && next.title === next.routine.name}
          size={redo?.when ?? next.size}
          go={go}
          art={next.art}
          rows={next.rows}
          onStart={startOfCard(next.routine)}
          under={lighter}
          onPress={() => {
            if (redo) return setOpened(redo.done);
            const { id: routineId, sport } = next.routine;
            if (sport === "cardio") navigation.navigate("CardioRoutine", { routineId });
            else navigation.navigate("PoolRoutine", { routineId, sport });
          }}
        />
      )}
      {!isRunning && next && isPool(next.routine) && noteFor(next.routine) !== "" && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>{noteFor(next.routine)}</Text>
      )}
      {!isRunning && next && "rows" in next && !!next.why && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>{next.why}</Text>
      )}
      {!isRunning && next && "rows" in next && isPool(next.routine) && needsBall(next.routine) && (
        <NoBall changed={changed} />
      )}
      {!isRunning && lift && (
        <Hero
          title={lift.title}
          plain={!redo && lift.title === lift.routine.name}
          size={redo?.when ?? aboutMinutes(lift.routine.exercises)}
          go={go}
          art={liftArt(lift.view)}
          rows={liftRows(lift.routine, lift.view)}
          onStart={startFor(lift.routine)}
          under={lighter}
          onPress={() => {
            if (redo) return setOpened(redo.done);
            navigation.navigate("Builder", { routineId: lift.routine.id });
          }}
        />
      )}
      {opened && "workout" in opened && (
        <WorkoutSheet workout={opened.workout} onClose={() => setOpened(null)} onDone={changed} />
      )}
      {opened && "cardio" in opened && (
        <CardioSheet uid={opened.cardio} onClose={() => setOpened(null)} onDone={changed} />
      )}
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
      {line !== "" && (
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
      )}
    </View>
  );
}

/** Of a set today: its weight and reps, or `null` without a weight. */
const loadOf = (view: DayView, key: string | undefined) => {
  const targets: Record<string, TargetView | undefined> = view.targets;
  const set = key === undefined ? undefined : targets[key]?.sets[0];
  return set?.kg ? set : null;
};

/** The bar or other thing of the first exercise that is done today. */
function liftArt(view: DayView): HeroArt | null {
  const { routine, items } = view;
  if (routine.sport !== "lift") return null;
  const at = routine.exercises.findIndex((_, i) => items[i]?.kind !== "out");
  const catalogId = routine.exercises[at]?.catalogId;
  return catalogId ? { kind: "lift", catalogId, kg: loadOf(view, items[at]?.key)?.kg ?? 0 } : null;
}

/** What Start gives, as the workout says it. */
const liftRows = (routine: Lift, view: DayView): HeroRow[] =>
  routine.exercises.map((exercise, i) => {
    const { name, catalogId } = exercise;
    return { name, catalogId, text: todayText(exercise, view, view.items[i]?.key, i) };
  });

function todayText(exercise: RoutineExercise, view: DayView, key: string | undefined, i: number) {
  if (view.items[i]?.kind === "out") return "Not today";
  const targets: Record<string, TargetView | undefined> = view.targets;
  const sets = key === undefined ? [] : (targets[key]?.sets ?? []);
  const [first] = sets;
  const amount = first && (first.reps ?? first.seconds);
  // Without a weight yet, the range says how heavy it can be
  if (!amount || isWeightMissing(first, exercise)) return setsText(exercise);
  if (first.kg) {
    const help = isHelp(exercise.catalogId) ? " help" : "";
    return `${first.kg} kg${help} × ${amount}${first.reps === null ? " s" : ""}`;
  }
  return setsText({ ...exercise, sets: sets.length, repsMin: amount, repsMax: amount });
}

const canStart = (next: Next): boolean =>
  "view" in next
    ? next.view.items.some(({ kind }) => kind !== "out")
    : next.routine.sport === "cardio"
      ? !next.again || !!next.again.cardio
      : next.rows.some(({ text }) => text !== "Not today");

const styles = StyleSheet.create({
  held: { minHeight: HERO_HEIGHT - 100, marginHorizontal: -SIZE.gutter },
  all: { gap: 8, marginBottom: 8 },
  grow: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
