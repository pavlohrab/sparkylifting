import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, StyleSheet, Text, View } from "react-native";
import { MUSCLE_NAME, musclesOf } from "../catalog/labels";
import type { CatalogExercise, Muscle } from "../catalog/types";
import { suggest } from "../core/build";
import { keyOf } from "../core/dayPlan";
import { addExercises, moveExercise, removeExercise, toggleSuperset } from "../core/draft";
import {
  type OwnExercise,
  type AnyRoutine,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { useToast } from "../ui/Toast";
import { BuilderFrame, type Opened, Opening, useEditor } from "./BuilderFrame";
import { BuilderRow, Still } from "./BuilderRow";
import { useBody } from "./useBody";
import { useDragRows } from "./useDragRows";
import { aboutMinutes, Volume } from "./BuilderVolume";
import { useFollow } from "./useFollow";
import { StartProgram } from "./StartWeights";
import { SwapSheet } from "./SwapSheet";

export { aboutMinutes } from "./BuilderVolume";

type Props = NativeStackScreenProps<LiftingStackParamList, "Builder">;
type LiftRoutine = Extract<Routine, { sport: "lift" }>;
const FOLDERS = ["Gym", "Home"];
/** The large muscles, which a suggestion should add. */
export const WATCHED: Muscle[] = [
  "chest",
  "lats",
  "upper-back",
  "front-delts",
  "side-delts",
  "rear-delts",
  "biceps",
  "triceps",
  "abs",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
];
const SUGGESTIONS = 2;

const isLift = (routine: AnyRoutine | null | undefined): routine is LiftRoutine =>
  routine?.sport === "lift";
const empty = (): LiftRoutine => ({
  id: newUuid(),
  name: "",
  folder: null,
  sport: "lift",
  exercises: [],
});

export function Builder(props: Props) {
  return (
    <Screen>
      <Opening
        first={props.route.params ?? {}}
        isOne={isLift}
        empty={empty}
        onClose={props.navigation.goBack}
      >
        {(opened) => <Editor {...props} opened={opened} />}
      </Opening>
    </Screen>
  );
}

function Editor({ route, navigation, opened }: Props & { opened: Opened<LiftRoutine> }) {
  const editor = useEditor(navigation, opened);
  const { routine, now, scroll, change } = editor;
  const { colors } = useTheme();
  const { show } = useToast();
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [swapping, setSwapping] = useState<number | null>(null);
  const listTop = useRef(0);
  const showRow = useRef<number | null>(null);
  /** Of the rows, by their key. */
  const heights = useRef(new Map<string, number>());
  const { exercises } = routine;
  const keys = keysOf(exercises);
  const follow = useFollow(scroll, exercises);
  const drag = useDragRows(follow);

  const setExercises = (list: RoutineExercise[]) => change({ exercises: list });

  const used = useRef<RoutineExercise[] | null>(null);
  const added = route.params?.added;
  useEffect(() => {
    if (!added || used.current === added) return;
    used.current = added;
    if (added.length) {
      showRow.current = now.current.exercises.length;
      change({ exercises: addExercises(now.current.exercises, added) });
    }
    navigation.setParams({ added: undefined });
  }, [added, change, navigation, now]);

  const openOnly = (index: number | null) => {
    setOpenRow(index);
    follow.reset();
    drag.rest();
  };
  const removeAt = (index: number) => {
    const old = now.current.exercises;
    const removed = old[index];
    if (!removed) return;
    const left = removeExercise(old, index);
    const group = removed.supersetGroup;
    const isFirst = group !== null && old[index + 1]?.supersetGroup === group;
    const hasPartner = isFirst || (group !== null && old[index - 1]?.supersetGroup === group);
    const partner = hasPartner ? keysOf(left)[isFirst ? index : index - 1] : undefined;
    openOnly(null);
    setExercises(left);
    show(`${removed.name} removed.`, {
      undo: () => {
        const list = now.current.exercises;
        openOnly(null);
        if (list === left) return setExercises(old);
        const alone = { ...removed, supersetGroup: null };
        const at = partner === undefined ? -1 : keysOf(list).indexOf(partner);
        if (list[at]?.supersetGroup === null) {
          const pair = list.toSpliced(isFirst ? at : at + 1, 0, alone);
          return setExercises(toggleSuperset(pair, at));
        }
        // Never between the two of a pair
        const next = list[index]?.supersetGroup ?? null;
        const splits = next !== null && list[index - 1]?.supersetGroup === next;
        setExercises(list.toSpliced(splits ? index + 1 : index, 0, alone));
      },
    });
  };
  /** The program lifts that a swap took out, by exercise. */
  const swappedOut = useRef(new Map<string, RoutineExercise>());
  /**
   * The new one takes the sets and rest, and the reps when both count the same. A program stays
   * with the lift that it was made for, and comes back when that lift is chosen again.
   */
  const swap = (index: number, chosen: CatalogExercise | OwnExercise) => {
    setSwapping(null);
    Keyboard.dismiss();
    const list = now.current.exercises;
    const old = list[index];
    if (!old) return;
    if (old.program) swappedOut.current.set(keyOf(old), old);
    const made = routineExercise(chosen);
    const back = swappedOut.current.get(keyOf(made));
    const { sets, restSeconds, supersetGroup, repsMin, repsMax } = old;
    const next = list.with(
      index,
      back
        ? { ...back, restSeconds, supersetGroup }
        : {
            ...made,
            sets,
            restSeconds,
            supersetGroup,
            ...(made.timed === old.timed && { repsMin, repsMax }),
          },
    );
    const key = keysOf(next)[index]!;
    setExercises(next);
    show(old.program ? `${old.name} swapped and its program removed.` : `${old.name} swapped.`, {
      undo: () => {
        const current = now.current.exercises;
        const at = keysOf(current).indexOf(key);
        if (at < 0) return;
        const group = current[at]!.supersetGroup;
        setExercises(current.with(at, { ...old, supersetGroup: group }));
      },
    });
  };

  // Without broken groups, so that a move keeps each object
  const whole = addExercises(exercises, []);
  const move = (index: number, by: -1 | 1) => {
    const old = addExercises(now.current.exercises, []);
    const heightOf = (exercise: RoutineExercise) =>
      heights.current.get(keys[old.indexOf(exercise)]!) ?? 0;
    const topOf = (list: RoutineExercise[], to: number) =>
      list.slice(0, to).reduce((sum, exercise) => sum + heightOf(exercise), 0);
    const exercise = old[index];
    if (!exercise) return;
    const list = moveExercise(old, index, by);
    const at = list.indexOf(exercise);
    const moved = topOf(list, at) - topOf(old, index);
    drag.rest();
    if (openRow === index) {
      follow.move(moved);
      setOpenRow(at);
    } else openOnly(null); // Moved by the action of its handle
    setExercises(list);
    AccessibilityInfo.announceForAccessibility(`${exercise.name}, ${at + 1} of ${list.length}`);
  };
  /** Nothing when it changes nothing. */
  const ifMoves = (index: number, by: -1 | 1) =>
    moveExercise(whole, index, by).some((each, at) => each !== whole[at])
      ? () => move(index, by)
      : null;
  const pair = (index: number) => {
    const list = toggleSuperset(exercises, index);
    const changes = list.some((each, at) => each.supersetGroup !== exercises[at]?.supersetGroup);
    if (!changes) return null;
    return () => {
      setExercises(toggleSuperset(now.current.exercises, index));
    };
  };
  const addSuggested = (exercise: CatalogExercise) => {
    const old = now.current.exercises;
    const list = addExercises(old, [routineExercise(exercise)]);
    const key = keysOf(list).at(-1)!;
    setExercises(list);
    show(`${exercise.name} added.`, {
      undo: () => {
        const current = now.current.exercises;
        const at = keysOf(current).indexOf(key);
        if (at < 0) return;
        openOnly(null);
        setExercises(removeExercise(current, at));
      },
    });
  };

  const dragRows = () =>
    now.current.exercises.map((exercise, at) => ({
      height: heights.current.get(keysOf(now.current.exercises)[at]!) ?? 0,
      group: exercise.supersetGroup,
    }));
  const drop = (order: number[]) => {
    const old = addExercises(now.current.exercises, []);
    setOpenRow((open) => (open === null ? null : order.indexOf(open)));
    setExercises(order.map((from) => old[from]!));
  };

  const letters = lettersOf(exercises);
  return (
    <BuilderFrame
      editor={editor}
      title={editor.isSaved ? "Edit routine" : "New routine"}
      canSave={exercises.length > 0}
      folders={FOLDERS}
      onScroll={(y) => {
        follow.onScroll(y);
        drag.onScroll();
      }}
      room={follow.room}
      held={drag.active}
      after={
        <SwapSheet
          exercise={swapping === null ? null : (exercises[swapping] ?? null)}
          has={exercises.flatMap(({ catalogId, ownId }) => catalogId ?? ownId ?? [])}
          onClose={() => setSwapping(null)}
          onChoose={(chosen) => swapping !== null && swap(swapping, chosen)}
        />
      }
    >
      {exercises.length > 0 && (
        <Text style={[styles.time, { color: colors.ink }]}>{aboutMinutes(exercises)}</Text>
      )}
      {route.params?.note && (
        <Text style={[styles.text, styles.note, { color: colors.ink }]}>{route.params.note}</Text>
      )}
      {exercises.length > 0 && <Volume exercises={exercises} />}
      <View testID="exercises" onLayout={(e) => (listTop.current = e.nativeEvent.layout.y)}>
        {exercises.map((exercise, index) => (
          <BuilderRow
            key={keys[index]}
            exercise={exercise}
            start={
              editor.isSaved && exercise.program ? (
                <StartProgram routineId={routine.id} exercise={exercise} />
              ) : null
            }
            letter={letters[index] ?? null}
            open={openRow === index}
            onToggle={() => {
              Keyboard.dismiss();
              openOnly(openRow === index ? null : index);
            }}
            onChange={(next) => {
              const list = now.current.exercises;
              setExercises(list.with(index, next(list[index]!)));
            }}
            onRemove={() => removeAt(index)}
            onSwap={() => {
              Keyboard.dismiss();
              setSwapping(index);
            }}
            drag={{
              ...drag.look(index, keys[index]!),
              onStart: (dy) =>
                drag.start(
                  {
                    index,
                    keys,
                    rows: dragRows,
                    // Another one stays open: without it the list is shorter, and the row leaves the finger
                    onStart: () => openRow === index && openOnly(null),
                    onDrop: drop,
                  },
                  dy,
                ),
              onMove: (dy, y) => drag.move(index, dy, y),
              onEnd: (canceled) => drag.end(index, canceled),
            }}
            onUp={ifMoves(index, -1)}
            onDown={ifMoves(index, 1)}
            onSuperset={pair(index)}
            onShow={() => {
              Keyboard.dismiss();
              navigation.navigate("Exercise", { id: (exercise.catalogId ?? exercise.ownId)! });
            }}
            onPlace={({ y, height }) => {
              heights.current.set(keys[index]!, height);
              drag.onPlace();
              if (showRow.current !== index) return;
              showRow.current = null;
              scroll.current?.scrollTo({ y: listTop.current + y - 12 });
            }}
          />
        ))}
      </View>
      <View style={styles.add}>
        <Button
          kind={exercises.length ? "soft" : "main"}
          icon="plus"
          label="Add exercises"
          onPress={() => {
            Keyboard.dismiss();
            navigation.navigate("ChooseExercise", {
              returnTo: "Builder",
              has: exercises.flatMap(({ catalogId, ownId }) => catalogId ?? ownId ?? []),
            });
          }}
        />
      </View>
      {exercises.length > 0 && (
        <Suggested name={routine.name} exercises={exercises} onAdd={addSuggested} />
      )}
    </BuilderFrame>
  );
}

/** "A" for the first superset, "B" for the next one. */
function lettersOf(exercises: RoutineExercise[]): (string | null)[] {
  const groups = [...new Set(exercises.flatMap(({ supersetGroup }) => supersetGroup ?? []))];
  return exercises.map(({ supersetGroup }) =>
    supersetGroup === null ? null : String.fromCharCode(65 + groups.indexOf(supersetGroup)),
  );
}

/** The same exercise can be there twice. */
function keysOf(exercises: RoutineExercise[]): string[] {
  const seen = new Map<string, number>();
  return exercises.map(({ catalogId, ownId, name }) => {
    const id = catalogId ?? ownId ?? name;
    const times = seen.get(id) ?? 0;
    seen.set(id, times + 1);
    return `${id} ${times}`;
  });
}

/**
 * What the routine is for: the muscles in its name and those that it mainly trains. Without one in
 * the name, those that help count too.
 */
function targetsOf(name: string, exercises: RoutineExercise[]): Muscle[] {
  const named = (Object.keys(MUSCLE_NAME) as Muscle[]).filter((muscle) =>
    new RegExp(`\\b${MUSCLE_NAME[muscle]}\\b`, "i").test(name),
  );
  const trained = exercises.flatMap(({ muscles }) => [
    ...(muscles?.main ?? []),
    ...(named.length ? [] : (muscles?.helping ?? [])),
  ]);
  return [...new Set([...named, ...trained])];
}

function Suggested(p: {
  name: string;
  exercises: RoutineExercise[];
  onAdd: (exercise: CatalogExercise) => void;
}) {
  const { colors } = useTheme();
  // A number of sets changes no suggestion
  const targets = targetsOf(p.name, p.exercises).join(" ");
  const ids = p.exercises.flatMap(({ catalogId }) => catalogId ?? []).join(" ");
  const body = useBody();
  const found = useMemo(
    () =>
      body
        ? suggest(
            ids ? ids.split(" ") : [],
            WATCHED,
            SUGGESTIONS,
            body,
            targets ? (targets.split(" ") as Muscle[]) : [],
          )
        : [],
    [ids, targets, body],
  );
  if (!found.length) return null;
  return (
    <View testID="suggested" style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Suggested
      </Text>
      {found.map((exercise) => (
        <View key={exercise.id} style={[styles.suggestion, { borderColor: colors.line }]}>
          <Still catalogId={exercise.id} name={exercise.name} />
          <View style={styles.suggestionText}>
            <Text style={[styles.name, { color: colors.ink }]}>{exercise.name}</Text>
            <Text style={[styles.sub, { color: colors.ink2 }]}>{musclesOf(exercise)}</Text>
          </View>
          <Press
            label={`Add ${exercise.name}`}
            onPress={() => p.onAdd(exercise)}
            style={{ ...styles.addOne, backgroundColor: colors.soft }}
          >
            <Text style={[styles.addText, { color: colors.ink }]}>Add</Text>
          </Press>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  note: { marginTop: 14 },
  time: { marginTop: 12, fontFamily: FONT.semibold, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  add: { marginTop: 16 },
  section: { marginTop: 26 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  suggestionText: { flex: 1 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  addOne: {
    minWidth: 54,
    minHeight: SIZE.touch,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: SIZE.buttonRadius,
  },
  addText: { fontFamily: FONT.bold, fontSize: 15 },
});
