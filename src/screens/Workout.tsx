import {
  type RouteProp,
  StackActions,
  useFocusEffect,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useKeepAwake } from "expo-keep-awake";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { momentOf } from "../core/body";
import { seeWhy } from "../core/capped";
import { guessedIds } from "../core/guess";
import type { OwnExercise, RoutineExercise } from "../core/routineTypes";
import {
  addSet,
  changeRest,
  changeSet,
  type LiveExercise,
  type LiveSession,
  type LiveSet,
  nextSetId,
  stopRest,
  tick,
  untick,
} from "../core/running";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { useServices } from "../services/types";
import { asFew } from "../services/lighterStart";
import type { DayView, Running, WorkoutServices } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Burst } from "../ui/Burst";
import { Button } from "../ui/Button";
import { RestBar } from "../ui/RestBar";
import { Screen } from "../ui/Screen";
import { Stat } from "../ui/Stat";
import { ToastSlot, useToast } from "../ui/Toast";
import { ChangedToday } from "./ChangedToday";
import { ChangeSheets } from "./ChangeSheets";
import { DiscardMenu } from "./DiscardMenu";
import { lighterToday } from "./painWords";
import { useMine } from "./useMine";
import { useRunning } from "./useRunning";
import { useSetPad } from "./useSetPad";
import { openSetHint, type Why, WhySheet } from "./WhySheet";
import { Time } from "./Time";
import { WorkoutExercise } from "./WorkoutExercise";

const keyOf = (e: RoutineExercise) => e.catalogId ?? e.ownId ?? "";

function withName(exercise: LiveExercise, own: OwnExercise[]): LiveExercise {
  const name = own.find((one) => one.id === exercise.key)?.name ?? exercise.name;
  return name === exercise.name ? exercise : { ...exercise, name };
}

/** Why this exercise isn't as planned, or what to watch in it. Empty when there is nothing to say. */
function reasonFor({ day }: Running, key: string): string {
  const item = day.items.find((one) => one.key === key);
  const target = day.targets[key];
  // From the third time on, this is what to say about it, also in the middle of the workout
  const why = seeWhy(target?.pains ?? 0) ?? lighterToday(target, item) ?? target?.why ?? "";
  // A warning on a planned exercise is only in its item. It comes first
  if (item?.kind !== "planned") return why;
  return [item.why, why].filter(Boolean).join(" ");
}

/** A long break, or a lighter day that was too hard. Not the body, which one tap mustn't set aside. */
function canDoAsPlanned({ day, asPlanned }: Running, exercise: LiveExercise): boolean {
  const { key, sets } = exercise;
  return (
    day.targets[key]?.from === "light" &&
    day.items.find((one) => one.key === key)?.kind === "planned" &&
    !asPlanned.includes(key) &&
    sets.some((set) => set.completedAt === null && !set.warmup)
  );
}

/**
 * The open sets get the full target. What is done stays. It is outside the component, because the
 * React compiler can't compile one that has this `try` in it.
 */
async function doAsPlanned(
  workout: WorkoutServices,
  day: DayView,
  exercise: RoutineExercise,
  show: (text: string) => void,
) {
  const key = keyOf(exercise);
  try {
    const today = momentOf(new Date()).day;
    const only = { ...day.routine, sport: "lift" as const, exercises: [exercise] };
    const full = await workout.prepare(only, today, [key]);
    const target = full.targets[key];
    const item = full.items[0];
    if (!target || !item) return;
    await workout.change((r) => {
      const live = r.session.exercises.find((e) => e.key === key);
      const working = live?.sets.filter((set) => !set.warmup) ?? [];
      const next = working.reduce((s, set, place) => {
        const to = target.sets[place] ?? target.sets.at(-1);
        if (set.completedAt !== null || !to) return s;
        return changeSet(s, set.id, { kg: to.kg, reps: to.reps, seconds: to.seconds });
      }, r.session);
      return {
        ...r,
        session: next,
        asPlanned: [...r.asPlanned, key],
        day: {
          ...r.day,
          items: r.day.items.map((one) => (one.key === key ? item : one)),
          targets: { ...r.day.targets, [key]: asFew(target, r.day.targets[key]) },
          changes: [...r.day.changes.filter((one) => one.key !== key), ...full.changes],
        },
      };
    });
  } catch (error) {
    addLog(`[Lifting] Could not set the planned weight: ${error}`, "ERROR");
    show("The weight couldn’t be changed. Try again.");
  }
}

export function Workout() {
  const { workout } = useServices();
  const { show } = useToast();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList, "Workout">>();
  const added = useRoute<RouteProp<LiftingStackParamList, "Workout">>().params?.added;
  const running = useRunning();
  // The workout has the names from its start, and an own exercise can get a new one since
  const { own } = useMine();
  const [why, setWhy] = useState<Why | null>(null);
  const [listing, setListing] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [chosenSet, setChosenSet] = useState<{ entryId: string; setId: string } | null>(null);
  const forgetAdded = useCallback(() => navigation.setParams({ added: undefined }), [navigation]);
  const [burst, setBurst] = useState<{ id: string; x: number; y: number; big: boolean } | null>(
    null,
  );
  /** Where the finger is, for the burst of a tick. */
  const touch = useRef<{ x: number; y: number } | null>(null);
  const { top } = useSafeAreaInsets();
  const pad = useSetPad(running, (set) => onTick(set));
  useKeepAwake();
  // A notification can be tapped after its workout was discarded, and Back comes here from Saved
  useFocusEffect(
    useCallback(() => {
      if (!workout.running()) {
        navigation.dispatch(StackActions.popTo("Tabs", { screen: "Train" }));
      }
    }, [navigation, workout]),
  );
  // The notification link opens this screen, and a swim has its own
  const isSwim = !!running?.pool;
  useEffect(() => {
    if (isSwim) navigation.dispatch(StackActions.replace("Swim"));
  }, [isSwim, navigation]);

  if (!running || running.pool) {
    return (
      <Screen>
        <BackBar icon="chevron-down" onBack={navigation.goBack} />
      </Screen>
    );
  }
  const { session, day } = running;
  const planned = day.routine.sport === "lift" ? day.routine.exercises : [];
  const sets = session.exercises.flatMap((e) => e.sets).filter((set) => !set.warmup);
  const done = sets.filter((set) => set.completedAt !== null).length;
  const nextId = nextSetId(session);
  const isEmpty = session.exercises.length === 0;

  const onRest = (f: (s: LiveSession) => LiveSession) =>
    void workout.change((r) => ({ ...r, session: f(r.session) }));

  const burstAt = (id: string) => {
    const at = touch.current;
    touch.current = null;
    const exercise = session.exercises.find((e) => e.sets.some((set) => set.id === id));
    const set = exercise?.sets.find((one) => one.id === id);
    if (!at || !exercise || set?.completedAt !== null) return;
    const big = exercise.sets.every((one) => one.id === id || one.completedAt !== null);
    setBurst({ id, x: at.x, y: at.y - top, big });
  };

  function onTick({ id }: LiveSet) {
    pad.hide();
    burstAt(id);
    void workout.change((r) => {
      const now = r.session.exercises.flatMap((e) => e.sets).find((set) => set.id === id);
      const isDone = now !== undefined && now.completedAt !== null;
      const next = isDone ? untick(r.session, id) : tick(r.session, id, new Date().toISOString());
      return { ...r, session: next };
    });
  }

  return (
    <Screen top="now">
      <BackBar
        back="now"
        title={session.name}
        icon="chevron-down"
        onBack={navigation.goBack}
        right={
          <View style={styles.right}>
            <Button
              // Add exercise is the main one while there is nothing to finish
              kind={isEmpty ? "soft" : "main"}
              small
              label="Finish"
              onPress={() => {
                pad.hide();
                navigation.navigate("Finish");
              }}
            />
            <DiscardMenu session={session} onGone={navigation.goBack} />
          </View>
        }
      />
      {/* Also the touches of the number pad, for the burst of Set done */}
      <View
        style={styles.body}
        onTouchStart={(e) => {
          touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        }}
      >
        <ScrollView {...pad.list} keyboardShouldPersistTaps="handled">
          <View ref={pad.content} collapsable={false} style={styles.page}>
            <View style={[styles.stats, { borderColor: colors.line }]}>
              <Time startedAt={session.startedAt} />
              {!isEmpty && <Stat name="Sets" value={`${done} of ${sets.length}`} />}
            </View>
            {/* A lighter weight, or the same one, is said at its exercise */}
            {day.changes.some(({ kind }) => kind === "out") && (
              <Button kind="soft" label="Changed for today" onPress={() => setListing(true)} />
            )}
            {session.exercises.map((exercise, place) => {
              const asRoutine = planned.find((e) => keyOf(e) === exercise.key);
              // Never after a pain
              const orMore = running.hurt.some((one) => one.key === exercise.key)
                ? undefined
                : day.targets[exercise.key]?.sets.map((set) => !!set.orMore);
              const hint = orMore?.includes(true) ? openSetHint(asRoutine) : "";
              const said = reasonFor(running, exercise.key) || hint;
              // The hint of the first time is the same for many exercises. Once is enough
              const isSaid =
                said.startsWith("This is your first time") &&
                session.exercises
                  .slice(0, place)
                  .some((one) => reasonFor(running, one.key) === said);
              const reason = isSaid ? "" : said;
              return (
                <WorkoutExercise
                  key={exercise.entryId}
                  exercise={withName(exercise, own)}
                  planned={asRoutine}
                  orMore={orMore}
                  guessed={guessedIds(session, exercise.key, day.targets[exercise.key])}
                  reason={reason}
                  // Only the card that has it, so a tick doesn't redraw the rows of the others
                  nextId={exercise.sets.some((set) => set.id === nextId) ? nextId : undefined}
                  onOpen={() => navigation.navigate("Exercise", { id: exercise.key })}
                  onWhy={() => asRoutine && setWhy({ exercise: asRoutine, reason })}
                  onOptions={() => {
                    pad.hide();
                    setMenu(exercise.entryId);
                  }}
                  onSet={({ id }) => {
                    pad.hide();
                    setChosenSet({ entryId: exercise.entryId, setId: id });
                  }}
                  onAsPlanned={
                    asRoutine && canDoAsPlanned(running, exercise)
                      ? () => void doAsPlanned(workout, day, asRoutine, show)
                      : undefined
                  }
                  onTick={onTick}
                  typing={pad.typing}
                  onLighter={(setIds, kg) => {
                    pad.hide();
                    void workout.change((r) => ({
                      ...r,
                      session: setIds.reduce((s, id) => changeSet(s, id, { kg }), r.session),
                    }));
                  }}
                  kept={running.kept}
                  onKeep={(id) =>
                    void workout.change((r) => ({ ...r, kept: [...(r.kept ?? []), id] }))
                  }
                  onAddSet={() =>
                    void workout.change((r) => ({
                      ...r,
                      session: addSet(r.session, exercise.entryId, newUuid()),
                    }))
                  }
                />
              );
            })}
            {isEmpty && (
              <Text style={[styles.text, { color: colors.ink2 }]}>No exercises yet.</Text>
            )}
            <Button
              kind={isEmpty ? "main" : "soft"}
              icon="plus"
              label="Add exercise"
              onPress={() => {
                pad.hide();
                const has = session.exercises.map((e) => e.key);
                navigation.navigate("ChooseExercise", { returnTo: "Workout", has });
              }}
            />
          </View>
        </ScrollView>
        <ToastSlot bottom={!session.rest && !pad.pad} />
        {session.rest && (
          <RestBar
            session={session}
            onChange={(by) => onRest((s) => changeRest(s, by, new Date().toISOString()))}
            onSkip={() => onRest(stopRest)}
            onEnd={() => onRest(stopRest)}
            slim={pad.pad !== null}
          />
        )}
        {pad.pad}
      </View>
      {burst && <Burst key={burst.id} {...burst} onDone={() => setBurst(null)} />}
      <WhySheet why={why} onClose={() => setWhy(null)} />
      <ChangeSheets
        running={running}
        own={own}
        swapping={swapping}
        onSwapping={setSwapping}
        menu={menu}
        chosenSet={chosenSet}
        onClose={() => {
          setMenu(null);
          setChosenSet(null);
        }}
        added={added}
        onAddedUsed={forgetAdded}
      />
      <ChangedToday
        open={listing}
        onClose={() => setListing(false)}
        changes={day.changes}
        items={day.items}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  right: { flexDirection: "row", alignItems: "center", gap: 4 },
  page: { paddingHorizontal: SIZE.gutter, paddingBottom: 32, gap: 8 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 28,
    rowGap: 8,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
});
