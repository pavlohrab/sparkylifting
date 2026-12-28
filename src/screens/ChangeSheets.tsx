import { useEffect, useEffectEvent, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { byId, type CatalogExercise } from "../catalog/types";
import { momentOf, type InjuryArea } from "../core/body";
import { outPlace } from "../core/dayPlan";
import { type OwnExercise, type RoutineExercise, routineExercise } from "../core/routineTypes";
import type { LiveExercise } from "../core/running";
import { otherMovement } from "../core/similar";
import { addLog } from "../log";
import { type LiftingServices, useServices } from "../services/types";
import type { AddResult, Running, WorkoutServices } from "../services/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { SwapSheet } from "./SwapSheet";
import { useBody } from "./useBody";

/** The places that can hurt, as the person says them. */
const PLACES: [string, InjuryArea][] = [
  ["Shoulder", "shoulder"],
  ["Elbow or hand", "arm"],
  ["Back", "back"],
  ["Hip or groin", "hip"],
  ["Knee", "knee"],
  ["Ankle or foot", "ankle"],
];

type Show = ReturnType<typeof useToast>["show"];
type Bring = (asPlanned: boolean) => Promise<AddResult>;
/** An exercise that the body leaves out today, and what a yes does with it. */
type LeftOut = { exercise: RoutineExercise; note: string; ask: string | null; bring: Bring };

/** A tap this soon after an answer was meant for the question before. */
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
    const place = outPlace(exercise, await body.read(today()));
    const note = place ? `Not today. It loads ${place}.` : result.item.why;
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
    const { saved, undo } = await workout.hurts(entryId, area, today());
    const running = workout.running();
    const exercise = running?.session.exercises.find((e) => e.entryId === entryId);
    const isOpen = exercise?.sets.some((set) => set.completedAt === null && !set.warmup);
    const why = running?.day.targets[exercise?.key ?? ""]?.why;
    const said = isOpen && why ? why : "Noted. Skip it or swap it today.";
    show(saved ? said : "The pain couldn’t be saved.", {
      undo: () =>
        void undo().catch((error: unknown) => {
          addLog(`[Lifting] Could not take back the pain: ${error}`, "ERROR");
          show("The pain couldn’t be taken back.");
        }),
    });
  } catch (error) {
    addLog(`[Lifting] Could not note the pain: ${error}`, "ERROR");
    show("The pain couldn’t be saved. Try again.");
  }
}

type Props = {
  running: Running;
  own: OwnExercise[];
  /** The `entryId` of the exercise whose Swap sheet is open. */
  swapping: string | null;
  onSwapping: (entryId: string | null) => void;
  /** What came back from the full list, used once. */
  added: RoutineExercise[] | undefined;
  onAddedUsed: () => void;
};

/** Swap, It hurts, and the question for an exercise that the body leaves out. */
export function ChangeSheets(p: Props) {
  const { colors } = useTheme();
  const { workout, body } = useServices();
  const { show } = useToast();
  const { swapping, onSwapping, added, onAddedUsed, running } = p;
  const [where, setWhere] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<LeftOut[]>([]);
  const [asking, setAsking] = useState(false);
  /** Each tap lowers the weights once more, so a second one on the same question doesn't count. */
  const answered = useRef(false);
  const answeredAt = useRef(0);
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
    if (out) setLeftOut((list) => [...list, out]);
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
    if (!from) return;
    onSwapping(null);
    const to = routineExercise(p.own.find((one) => one.id === chosen.id) ?? byId(chosen.id)!);
    void bring(to, (asPlanned) => workout.swap(from, to, today(), asPlanned));
  };

  const hurts = async (place: InjuryArea) => {
    const entryId = where;
    if (!entryId || answered.current) return;
    answered.current = true;
    setWhere(null);
    await sayHurts(workout, entryId, place, show);
    onSwapping(entryId);
  };

  const current = leftOut[0];
  const next = () => {
    setAsking(false);
    setLeftOut((list) => list.slice(1));
  };
  const asPlanned = () => {
    if (!current || Date.now() - answeredAt.current < SECOND_TAP) return;
    if (current.ask && !asking) return setAsking(true);
    answeredAt.current = Date.now();
    next();
    void bring(current.exercise, current.bring, true);
  };

  return (
    <>
      <SwapSheet
        exercise={asRoutine}
        has={has}
        first={first}
        onClose={() => onSwapping(null)}
        onChoose={swap}
        footer={
          <Button
            kind="danger"
            label="It hurts"
            onPress={() => {
              answered.current = false;
              setWhere(swapping);
              onSwapping(null);
            }}
          />
        }
      />
      <Sheet title="Where?" open={where !== null} onClose={() => setWhere(null)}>
        <View style={styles.places}>
          {PLACES.map(([name, place]) => (
            <Chip key={place} label={name} onPress={() => void hurts(place)} />
          ))}
        </View>
      </Sheet>
      <Sheet title={current?.exercise.name ?? ""} open={current !== undefined} onClose={next}>
        {current && (
          <View style={styles.ask}>
            <Text style={[styles.text, { color: colors.ink }]}>
              {asking ? current.ask : current.note}
            </Text>
            {/* Where Do as planned was, so that two quick taps there say no */}
            {asking && <Button kind="main" label="Leave it out" onPress={next} />}
            <Button
              kind="soft"
              label={asking ? "Do it anyway" : "Do as planned"}
              onPress={asPlanned}
            />
          </View>
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  places: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingVertical: 4 },
  ask: { gap: 10 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
