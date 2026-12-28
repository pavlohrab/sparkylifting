import { usePreventRemove } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
  type ComponentRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MUSCLE_NAME, musclesOf } from "../catalog/labels";
import type { CatalogExercise, Muscle } from "../catalog/types";
import { suggest } from "../core/build";
import { addExercises, moveExercise, removeExercise, toggleSuperset } from "../core/draft";
import {
  type OwnExercise,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../core/routineTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { newUuid } from "../newUuid";
import { isEmptyName } from "../services/exercisesTypes";
import type { RoutineServices } from "../services/routinesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { SheetInput } from "../ui/SheetInput";
import { useToast } from "../ui/Toast";
import { takeTyped } from "../ui/typing";
import { useKeyboard } from "../ui/useKeyboard";
import { BuilderRow, Still } from "./BuilderRow";
import { useBody } from "./useBody";
import { aboutMinutes, Volume } from "./BuilderVolume";
import { SwapSheet } from "./SwapSheet";

export { aboutMinutes } from "./BuilderVolume";

type Props = NativeStackScreenProps<LiftingStackParamList, "Builder">;
type LiftRoutine = Extract<Routine, { sport: "lift" }>;
type Opened = {
  routine: LiftRoutine;
  /** The saved one, or an empty one. What differs from it can get lost. */
  before: LiftRoutine;
  isSaved: boolean;
  /** The app made it, and the store has nothing of it yet. */
  isStart: boolean;
  folders: string[];
};

const NO_NAME = "Give it a name.";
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

const isLift = (routine: Routine | null | undefined): routine is LiftRoutine =>
  routine?.sport === "lift";
const same = (a: LiftRoutine, b: LiftRoutine) => JSON.stringify(a) === JSON.stringify(b);
const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

const keep = (routines: RoutineServices, routine: LiftRoutine) =>
  void routines.keepDraft(routine).catch((error: unknown) => failed("keep the draft", error));

async function read(
  routines: RoutineServices,
  { routineId, start }: NonNullable<Props["route"]["params"]>,
): Promise<Opened> {
  const [all, drafts] = await Promise.all([routines.list(), routines.drafts()]);
  const folders = all.flatMap(({ folder }) => folder ?? []);
  const id = routineId ?? start?.id;
  const draft = drafts.filter(isLift).find((each) => each.id === id);
  const saved = all.find((each) => each.id === id);
  if (isLift(saved))
    return { routine: draft ?? saved, before: saved, isSaved: true, isStart: false, folders };
  const before: LiftRoutine = {
    id: draft?.id ?? start?.id ?? newUuid(),
    name: "",
    folder: null,
    sport: "lift",
    exercises: [],
  };
  const isStart = !draft && isLift(start);
  const routine = draft ?? (isLift(start) ? start : before);
  return { routine, before, isSaved: false, isStart, folders };
}

export function Builder(props: Props) {
  const { routines } = useServices();
  const { params } = props.route;
  const [opened, setOpened] = useState<Opened | "failed" | null>(null);
  const [tries, setTries] = useState(0);
  // Only what it was opened with counts. `added` comes later.
  const [first] = useState(params ?? {});
  useEffect(() => {
    let gone = false;
    read(routines, first).then(
      (now) => {
        if (gone) return;
        setOpened(now);
        if (now.isStart) keep(routines, now.routine);
      },
      (error: unknown) => {
        failed("open the routine", error);
        if (!gone) setOpened("failed");
      },
    );
    return () => {
      gone = true;
    };
  }, [first, routines, tries]);
  if (opened && opened !== "failed") return <Editor {...props} opened={opened} />;
  return (
    <Screen>
      <Bar title="" onClose={props.navigation.goBack} />
      {opened && (
        <View style={styles.failed}>
          <Problem text="The routine couldn’t be opened." />
          <Button
            kind="soft"
            label="Try again"
            onPress={() => {
              setOpened(null);
              setTries(tries + 1);
            }}
          />
        </View>
      )}
    </Screen>
  );
}

function Editor({ route, navigation, opened }: Props & { opened: Opened }) {
  const { before, isSaved } = opened;
  const { colors } = useTheme();
  const { routines } = useServices();
  const { show } = useToast();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const [routine, setRoutine] = useState(opened.routine);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [nameless, setNameless] = useState(false);
  const [swapping, setSwapping] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"leave" | "delete" | "folder" | null>(null);
  /** How the screen goes, once nothing holds it any more. */
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const now = useRef(routine);
  /** While it saves, deletes or leaves, and after that. */
  const busy = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const listTop = useRef(0);
  const showRow = useRef<number | null>(null);
  /** Of the rows, by their key. */
  const heights = useRef(new Map<string, number>());
  const scrolled = useRef(0);
  /** Where the list goes with a row that just moved. */
  const follow = useRef<number | null>(null);
  /** Room for that at the ends of the list, until a row is opened, closed or removed. */
  const [room, setRoom] = useState({ paddingTop: 0, minHeight: 0 });
  const screen = useWindowDimensions().height;
  const { exercises } = routine;
  const keys = keysOf(exercises);

  // The list scrolls along, so the button stays under the finger for the next tap
  useLayoutEffect(() => {
    if (follow.current === null) return;
    scrolled.current = follow.current;
    follow.current = null;
    scroll.current?.scrollTo({ y: scrolled.current, animated: false });
  }, [exercises]);

  const change = useCallback(
    (part: Partial<LiftRoutine>) => {
      if (busy.current) return;
      now.current = { ...now.current, ...part };
      setRoutine(now.current);
      keep(routines, now.current);
    },
    [routines],
  );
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
  }, [added, change, navigation]);

  usePreventRemove(!leave && !same(routine, before), ({ data }) => {
    if (busy.current) return;
    takeTyped();
    waiting.current = () => navigation.dispatch(data.action);
    Keyboard.dismiss();
    setSheet("leave");
  });
  useEffect(() => leave?.(), [leave]);
  const goAway = (how: () => void) => {
    setSheet(null);
    setLeave(() => how);
  };
  const close = () => {
    if (busy.current) return navigation.goBack();
    if (same(now.current, before)) return goAway(navigation.goBack);
    // Asks here, because a number typed just now isn't drawn yet, and nothing holds the screen
    waiting.current = navigation.goBack;
    Keyboard.dismiss();
    setSheet("leave");
  };
  const dropDraft = () =>
    routines.dropDraft(before.id).catch((error: unknown) => failed("forget the draft", error));

  // Gone without a question, so nothing is left to go on with
  const gone = useEffectEvent(() => {
    if (busy.current) return;
    busy.current = true;
    if (same(now.current, before)) void dropDraft();
  });
  useEffect(() => () => gone(), []);

  const save = async () => {
    if (busy.current) return;
    if (isEmptyName(now.current.name)) {
      setNameless(true);
      scroll.current?.scrollTo({ y: 0 });
      field.current?.focus();
      AccessibilityInfo.announceForAccessibility(NO_NAME);
      return;
    }
    busy.current = true;
    try {
      // It forgets the draft too
      await routines.save({ ...now.current, name: now.current.name.trim() });
    } catch (error) {
      failed("save the routine", error);
      busy.current = false;
      show("The routine couldn’t be saved. Try again.");
      return;
    }
    Keyboard.dismiss();
    goAway(() => {
      navigation.goBack();
      show("Saved.");
    });
  };
  const discard = async () => {
    if (busy.current) return;
    busy.current = true;
    await dropDraft();
    goAway(waiting.current ?? navigation.goBack);
  };
  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    let undo: () => Promise<void>;
    try {
      ({ undo } = await routines.remove(before.id));
    } catch (error) {
      failed("delete the routine", error);
      busy.current = false;
      show("The routine couldn’t be deleted. Try again.");
      return;
    }
    goAway(() => {
      navigation.goBack();
      show("Routine deleted.", {
        undo: () =>
          void undo().catch((error: unknown) => {
            failed("bring the routine back", error);
            show("The routine couldn’t be brought back.");
          }),
      });
    });
  };

  const openOnly = (index: number | null) => {
    setOpenRow(index);
    setRoom({ paddingTop: 0, minHeight: 0 });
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
  /**
   * The new one takes the sets and rest, and the reps when both count the same. A program stays
   * with the lift that it was made for.
   */
  const swap = (index: number, chosen: CatalogExercise | OwnExercise) => {
    setSwapping(null);
    Keyboard.dismiss();
    const list = now.current.exercises;
    const old = list[index];
    if (!old) return;
    const made = routineExercise(chosen);
    const { sets, restSeconds, supersetGroup, repsMin, repsMax } = old;
    const next = list.with(index, {
      ...made,
      sets,
      restSeconds,
      supersetGroup,
      ...(made.timed === old.timed && { repsMin, repsMax }),
    });
    const key = keysOf(next)[index]!;
    setExercises(next);
    show(`${old.name} swapped.`, {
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
    const y = scrolled.current - room.paddingTop + moved;
    follow.current = Math.max(0, y);
    setRoom({ paddingTop: Math.max(0, -y), minHeight: screen + follow.current });
    setExercises(list);
    setOpenRow(at);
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

  const letters = lettersOf(exercises);
  const canSave = exercises.length > 0;
  return (
    <Screen>
      <Bar title={isSaved ? "Edit routine" : "New routine"} onClose={close}>
        <Press
          label="Save"
          disabled={!canSave}
          onPress={() => void save()}
          style={{ ...styles.save, backgroundColor: colors.action, opacity: canSave ? 1 : 0.45 }}
        >
          <Text style={[styles.saveText, { color: colors.onAction }]}>Save</Text>
        </Press>
      </Bar>
      <ScrollView
        ref={scroll}
        scrollEventThrottle={16}
        onScroll={(e) => (scrolled.current = e.nativeEvent.contentOffset.y)}
        keyboardShouldPersistTaps="handled"
        style={{ marginBottom: keyboard }}
        contentContainerStyle={[
          styles.inside,
          { paddingBottom: 24 + (keyboard ? 0 : bottom) },
          room,
        ]}
      >
        <NameField
          ref={field}
          value={routine.name}
          onChange={(name) => {
            setNameless(false);
            change({ name });
          }}
        />
        {nameless && <Problem text={NO_NAME} />}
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
              onUp={ifMoves(index, -1)}
              onDown={ifMoves(index, 1)}
              onSuperset={pair(index)}
              onShow={
                exercise.catalogId === null
                  ? null
                  : () => {
                      Keyboard.dismiss();
                      navigation.navigate("Exercise", { id: exercise.catalogId! });
                    }
              }
              onPlace={({ y, height }) => {
                heights.current.set(keys[index]!, height);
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
        <Folders
          folder={routine.folder}
          others={[before.folder, ...opened.folders]}
          onChange={(folder) => {
            change({ folder });
          }}
          onNew={() => {
            Keyboard.dismiss();
            setSheet("folder");
          }}
        />
        {isSaved && (
          <View style={styles.delete}>
            <Button
              kind="danger"
              label="Delete routine"
              onPress={() => {
                Keyboard.dismiss();
                setSheet("delete");
              }}
            />
          </View>
        )}
      </ScrollView>
      <SwapSheet
        exercise={swapping === null ? null : (exercises[swapping] ?? null)}
        has={exercises.flatMap(({ catalogId, ownId }) => catalogId ?? ownId ?? [])}
        onClose={() => setSwapping(null)}
        onChoose={(chosen) => swapping !== null && swap(swapping, chosen)}
      />
      <Sheet
        title={isSaved ? "Discard changes?" : "Discard this routine?"}
        open={sheet === "leave"}
        onClose={() => setSheet(null)}
        footer={
          <>
            <Button kind="soft" label="Keep editing" onPress={() => setSheet(null)} />
            <Button
              kind="danger"
              label={isSaved ? "Discard changes" : "Discard routine"}
              onPress={() => void discard()}
            />
          </>
        }
      >
        {null}
      </Sheet>
      <Sheet
        title="Delete this routine?"
        open={sheet === "delete"}
        onClose={() => setSheet(null)}
        footer={
          <>
            <Button kind="soft" label="Keep it" onPress={() => setSheet(null)} />
            <Button kind="danger" label="Delete" onPress={() => void remove()} />
          </>
        }
      >
        <Text style={[styles.text, { color: colors.ink }]}>Your past workouts stay.</Text>
      </Sheet>
      <Sheet
        title="New folder"
        open={sheet === "folder"}
        onClose={() => setSheet(null)}
        footer={<Button kind="main" label="Done" onPress={() => setSheet(null)} />}
      >
        <FolderField folder={routine.folder} onChange={(folder) => change({ folder })} />
      </Sheet>
    </Screen>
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

function Bar(p: { title: string; onClose: () => void; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <Press label="Close" onPress={p.onClose} style={styles.close}>
        <Icon name="x" />
      </Press>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {p.title}
      </Text>
      {p.children}
    </View>
  );
}

function Problem({ text }: { text: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.text, styles.problem, { color: colors.redInk }]}>{text}</Text>;
}

function NameField({
  ref,
  value,
  onChange,
}: {
  ref: RefObject<ComponentRef<typeof TextInput> | null>;
  value: string;
  onChange: (name: string) => void;
}) {
  const { colors } = useTheme();
  const [active, setActive] = useState(false);
  return (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={onChange}
      accessibilityLabel="Routine name"
      placeholder="Routine name"
      maxFontSizeMultiplier={1.5}
      placeholderTextColor={colors.ink2}
      autoComplete="off"
      returnKeyType="done"
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      style={[
        styles.nameField,
        { color: colors.ink, borderColor: active ? colors.ink : colors.line },
      ]}
    />
  );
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

function Folders(p: {
  folder: string | null;
  others: (string | null)[];
  onChange: (folder: string | null) => void;
  onNew: () => void;
}) {
  const { colors } = useTheme();
  const names = new Set([...p.others, ...FOLDERS, p.folder].filter((name) => name !== null));
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Folder
      </Text>
      <View style={styles.chips}>
        {[...names].map((name) => (
          <Chip
            key={name}
            label={name}
            on={name === p.folder}
            onPress={() => p.onChange(name === p.folder ? null : name)}
          />
        ))}
        <Chip label="New folder" icon="plus" onPress={p.onNew} />
      </View>
    </View>
  );
}

/** Every letter goes into the routine at once, so closing the sheet loses nothing. */
function FolderField(p: { folder: string | null; onChange: (folder: string | null) => void }) {
  const [typed, setTyped] = useState("");
  const [old] = useState(p.folder);
  return (
    <SheetInput
      label="Folder name"
      autoFocus
      value={typed}
      onChangeText={(text) => {
        setTyped(text);
        p.onChange(isEmptyName(text) ? old : text.trim());
      }}
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: SIZE.gutter,
  },
  close: {
    width: SIZE.touch,
    height: SIZE.touch,
    marginLeft: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  save: {
    minWidth: 60,
    minHeight: 46,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: SIZE.buttonRadius,
  },
  saveText: { fontFamily: FONT.bold, fontSize: 15 },
  failed: { alignItems: "flex-start", gap: 14, paddingHorizontal: SIZE.gutter },
  inside: { paddingHorizontal: SIZE.gutter },
  nameField: {
    minHeight: 52,
    paddingVertical: 8,
    paddingHorizontal: 0,
    borderBottomWidth: 2,
    fontFamily: FONT.bold,
    fontSize: 27,
    letterSpacing: -0.7,
  },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  problem: { marginTop: 8 },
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  delete: { marginTop: 26 },
});
