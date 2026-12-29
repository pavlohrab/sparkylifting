import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { byId, type CatalogExercise } from "../catalog/types";
import { momentOf, type InjuryArea } from "../core/body";
import { notToday } from "../core/dayPlan";
import { type OwnExercise, type RoutineExercise, routineExercise } from "../core/routineTypes";
import { type LiveExercise, movedOrder, reorder } from "../core/running";
import { otherMovement } from "../core/similar";
import { addLog } from "../log";
import { swapOut, takeExerciseOut, takeSetOut } from "../services/takeOut";
import { type LiftingServices, useServices } from "../services/types";
import type { AddResult, Running, WorkoutServices } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { lighterToday } from "./painWords";
import { SwapSheet } from "./SwapSheet";
import { WhereSheet } from "./WhereSheet";
import { useBody } from "./useBody";

type Show = ReturnType<typeof useToast>["show"];
type Bring = (asPlanned: boolean) => Promise<AddResult>;
/** An exercise that the body leaves out today, and what a yes does with it. */
type LeftOut = { exercise: RoutineExercise; note: string; ask: string | null; bring: Bring };

/** A tap this soon after a sheet came or changed was meant for what stood there before. */
const SECOND_TAP = 500;

const today = () => momentOf(new Date()).day;

/** The answer is `null` when the exercise came in, or couldn't. */
async function tryToBring(
  body: LiftingServices["body"],
  exercise: RoutineExercise,
  bring: Bring,
  asPlanned: boolean,
  show: Show,
): Promise<LeftOut | null> {
  try {
    const result = await bring(asPlanned);
    if (result.state === "added") return null;
    const note = notToday(exercise, await body.read(today())) ?? result.item.why;
    return { exercise, note, ask: result.item.ask, bring };
  } catch (error) {
    addLog(`[Lifting] Could not put an exercise into the workout: ${error}`, "ERROR");
    show("The exercise couldn’t be added. Try again.");
    return null;
  }
}

/** A pain that isn't saved must never look like one that is. */
async function sayHurts(
  workout: WorkoutServices,
  entryId: string,
  area: InjuryArea,
  show: Show,
): Promise<void> {
  try {
    const { saved, undo } = await workout.hurts(entryId, area, today(), () =>
      show("The pain still isn’t saved. Keep the app open and tick a set."),
    );
    const running = workout.running();
    const exercise = running?.session.exercises.find((e) => e.entryId === entryId);
    const isOpen = exercise?.sets.some((set) => set.completedAt === null && !set.warmup);
    const target = running?.day.targets[exercise?.key ?? ""];
    const item = running?.day.items.find((one) => one.key === exercise?.key);
    const why = lighterToday(target, item) ?? target?.why;
    const said = isOpen && why ? why : "Noted. Skip it or swap it today.";
    show(saved ? said : "The pain couldn’t be saved. Keep the app open.", {
      undo: () =>
        void undo().catch((error: unknown) => {
          addLog(`[Lifting] Could not take back the pain: ${error}`, "ERROR");
          show("The pain couldn’t be taken back. Change the weights in the sets.");
        }),
    });
  } catch (error) {
    addLog(`[Lifting] Could not note the pain: ${error}`, "ERROR");
    show("The pain couldn’t be saved. Try again.");
  }
}

/**
 * The sheets come up from the bottom, one after the other, so the second of two quick taps lands on a
 * button that the person hasn't read. After a pain it would also lower the weights once more.
 * `wait` notes a tap or a new sheet.
 */
export function useTaps() {
  const at = useRef(0);
  const wait = useCallback(() => {
    at.current = Date.now();
  }, []);
  const isTooSoon = useCallback(() => {
    const past = Date.now() - at.current;
    // Below 0 the phone clock was set back, and every button would stand still until it is as late again
    return past >= 0 && past < SECOND_TAP;
  }, []);
  return { wait, isTooSoon };
}

type Props = {
  running: Running;
  own: OwnExercise[];
  /** The `entryId` of the exercise whose Swap sheet is open. */
  swapping: string | null;
  onSwapping: (entryId: string | null) => void;
  /** The `entryId` of the exercise whose menu is open. */
  menu: string | null;
  /** The set whose number was tapped. */
  chosenSet: { entryId: string; setId: string } | null;
  onClose: () => void;
  /** What came back from the full list, used once. */
  added: RoutineExercise[] | undefined;
  onAddedUsed: () => void;
};

/** The menu of an exercise and of a set, Swap, It hurts, and the question for an exercise that the body leaves out. */
export function ChangeSheets(p: Props) {
  const { colors } = useTheme();
  const { workout, body } = useServices();
  const { show, hide } = useToast();
  const { swapping, onSwapping, added, onAddedUsed, running } = p;
  const [where, setWhere] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<LeftOut[]>([]);
  const [asking, setAsking] = useState(false);
  const { isTooSoon, wait } = useTaps();
  const used = useRef<RoutineExercise[]>(undefined);
  const now = useBody(swapping !== null);

  const { exercises } = running.session;
  const swapped: LiveExercise | undefined = exercises.find((e) => e.entryId === swapping);
  const planned = running.day.routine.sport === "lift" ? running.day.routine.exercises : [];
  const asRoutine = planned.find((e) => (e.catalogId ?? e.ownId) === swapped?.key) ?? null;
  const has = exercises.map((e) => e.key);
  const pains = running.day.targets[swapped?.key ?? ""]?.pains ?? 0;
  const area = running.hurt.find((one) => one.key === swapped?.key)?.area ?? null;
  const first =
    swapped && now && pains >= 3
      ? otherMovement(swapped.key, area, now)
          .filter(({ id }) => !has.includes(id))
          .slice(0, 3)
      : [];

  const bring = async (exercise: RoutineExercise, call: Bring, asPlanned = false) => {
    const out = await tryToBring(body, exercise, call, asPlanned, show);
    if (!out) return;
    wait();
    setLeftOut((list) => [...list, out]);
  };

  const addAll = useEffectEvent(async (chosen: RoutineExercise[]) => {
    for (const exercise of chosen) {
      await bring(exercise, (asPlanned) => workout.add(exercise, today(), asPlanned));
    }
  });
  useEffect(() => {
    if (!added || used.current === added) return;
    used.current = added;
    onAddedUsed();
    void addAll(added);
  }, [added, onAddedUsed]);

  const swap = (chosen: CatalogExercise | OwnExercise) => {
    const from = swapping;
    if (!from || isTooSoon()) return;
    onSwapping(null);
    const to = routineExercise(p.own.find((one) => one.id === chosen.id) ?? byId(chosen.id)!);
    void bring(to, async (asPlanned) => {
      const result = await swapOut(workout, from, to, today(), asPlanned);
      const said = result.added
        ? "Added."
        : result.kept
          ? "Swapped. Your finished sets stay."
          : "Swapped for today.";
      if (result.undo) show(said, { undo: result.undo });
      return result;
    });
  };

  const hurts = async (place: InjuryArea) => {
    const entryId = where;
    if (!entryId || isTooSoon()) return;
    wait();
    setWhere(null);
    await sayHurts(workout, entryId, place, show);
    // The sheet stays closed, so the lighter sets are what is seen. From the third pain on Swap
    // comes back with other movements
    const now = workout.running();
    const key = now?.session.exercises.find((e) => e.entryId === entryId)?.key;
    if ((now?.day.targets[key ?? ""]?.pains ?? 0) < 3) return;
    // The write can take a moment, and Swap comes only now
    wait();
    onSwapping(entryId);
  };

  const nameOf = (entryId: string | undefined) => {
    const exercise = exercises.find((e) => e.entryId === entryId);
    return p.own.find((one) => one.id === exercise?.key)?.name ?? exercise?.name ?? "";
  };
  const inMenu = exercises.find((e) => e.entryId === p.menu);
  // The second of two quick taps on the dots or a number lands on a button that nobody has read
  useEffect(() => {
    if (p.menu || p.chosenSet) wait();
  }, [p.menu, p.chosenSet, wait]);
  // A message would lie over "It hurts", the last button of the menu
  useEffect(() => {
    if (p.menu) hide();
  }, [p.menu, hide]);
  const moves = (by: -1 | 1) =>
    !!inMenu &&
    movedOrder(running.session, inMenu.entryId, by).some((id, i) => id !== exercises[i]?.entryId);
  /** What the menu does with its exercise. */
  const chosen = (call: (entryId: string) => void) => () => {
    const entryId = p.menu;
    if (!entryId || isTooSoon()) return;
    wait();
    p.onClose();
    call(entryId);
  };
  const move = (by: -1 | 1) =>
    chosen((entryId) => {
      void workout.change((r) => ({
        ...r,
        session: reorder(r.session, movedOrder(r.session, entryId, by)),
      }));
    });
  const removeExercise = chosen((entryId) => {
    const taken = takeExerciseOut(workout, entryId);
    if (taken) show(`${nameOf(entryId)} removed.`, { undo: taken.undo });
  });
  const ofSet = p.chosenSet ? exercises.find((e) => e.entryId === p.chosenSet?.entryId) : undefined;
  const setPlace = ofSet?.sets.filter((set) => !set.warmup) ?? [];
  const setNumber = setPlace.findIndex((set) => set.id === p.chosenSet?.setId) + 1;
  const setName = setNumber ? `Set ${setNumber}` : "Warm-up";
  const removeSet = () => {
    if (!p.chosenSet || isTooSoon()) return;
    const { entryId, setId } = p.chosenSet;
    wait();
    p.onClose();
    const taken = takeSetOut(workout, entryId, setId);
    if (!taken) return;
    const which = taken.number === "W" ? "Warm-up set" : `Set ${taken.number}`;
    show(`${which} of ${nameOf(entryId)} removed.`, { undo: taken.undo });
  };

  const current = leftOut[0];
  const next = () => {
    setAsking(false);
    setLeftOut((list) => list.slice(1));
  };
  const leaveIt = () => {
    if (isTooSoon()) return;
    wait();
    next();
  };
  const asPlanned = () => {
    if (!current || isTooSoon()) return;
    wait();
    if (current.ask && !asking) return setAsking(true);
    next();
    void bring(current.exercise, current.bring, true);
  };

  return (
    <>
      <Sheet title={nameOf(p.menu ?? undefined)} open={!!inMenu} onClose={p.onClose}>
        <View style={styles.ask}>
          <Button kind="soft" label="Swap" onPress={chosen(onSwapping)} />
          <Button kind="soft" label="Move up" disabled={!moves(-1)} onPress={move(-1)} />
          <Button kind="soft" label="Move down" disabled={!moves(1)} onPress={move(1)} />
          <Button kind="danger" label="Remove exercise" onPress={removeExercise} />
          {/* Last, where it has always been */}
          <Button kind="quiet" label="It hurts" onPress={chosen(setWhere)} />
        </View>
      </Sheet>
      <Sheet
        title={ofSet ? `${setName} of ${nameOf(ofSet.entryId)}` : ""}
        open={!!ofSet}
        onClose={p.onClose}
      >
        <Button kind="danger" label="Remove set" onPress={removeSet} />
      </Sheet>
      <SwapSheet
        exercise={asRoutine}
        has={has}
        first={first}
        onClose={() => onSwapping(null)}
        onChoose={swap}
      />
      <WhereSheet
        open={where !== null}
        onClose={() => setWhere(null)}
        onPlace={(place) => void hurts(place)}
      />
      <Sheet title={current?.exercise.name ?? ""} open={current !== undefined} onClose={next}>
        {current && (
          <View style={styles.ask}>
            <Text style={[styles.text, { color: colors.ink }]}>
              {asking ? current.ask : current.note}
            </Text>
            <Button
              kind={asking ? "danger" : "soft"}
              label={asking ? "Do it anyway" : "Do as planned"}
              onPress={asPlanned}
            />
            {/* Last, because the sheet grows upward and this stands where Do as planned was */}
            {asking && <Button kind="main" label="Leave it out" onPress={leaveIt} />}
          </View>
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  ask: { gap: 10 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
