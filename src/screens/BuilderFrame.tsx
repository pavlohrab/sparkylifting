/** What the builders of all sports share: the draft, leaving, saving, the name, the folder and deleting. */
import { usePreventRemove } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  type ComponentRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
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
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CARDIO } from "../cardio/switch";
import type { AnyRoutine } from "../core/routineTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { isEmptyName } from "../services/exercisesTypes";
import type { RoutineServices } from "../services/routinesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { SheetInput } from "../ui/SheetInput";
import { ToastSlot, useToast } from "../ui/Toast";
import { takeTyped } from "../ui/typing";
import { useKeyboard } from "../ui/useKeyboard";

export type Opened<R extends AnyRoutine> = {
  routine: R;
  /** The saved one, or an empty one. What differs from it can get lost. */
  before: R;
  isSaved: boolean;
  /** The app made it, and the store has nothing of it yet. */
  isStart: boolean;
  folders: string[];
};

type IsOne<R extends AnyRoutine> = (routine: AnyRoutine | null | undefined) => routine is R;
type First = { routineId?: string; start?: AnyRoutine };

const NO_NAME = "Give it a name.";

const same = (a: AnyRoutine, b: AnyRoutine) => JSON.stringify(a) === JSON.stringify(b);
const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

const keep = <R extends AnyRoutine>(routines: RoutineServices<R>, routine: R) =>
  void routines.keepDraft(routine).catch((error: unknown) => failed("keep the draft", error));

async function read<R extends AnyRoutine>(
  routines: RoutineServices<R>,
  { routineId, start }: First,
  isOne: IsOne<R>,
  empty: () => R,
  /** The routines of the other store. Only their folders are offered here. */
  beside: RoutineServices<AnyRoutine> | null,
): Promise<Opened<R>> {
  const [all, drafts, others] = await Promise.all([
    routines.list(),
    routines.drafts(),
    beside?.list().catch((error: unknown) => (failed("read the folders", error), [])) ?? [],
  ]);
  const folders = [...all, ...others].flatMap(({ folder }) => folder ?? []);
  const id = routineId ?? start?.id;
  const draft = drafts.filter(isOne).find((each) => each.id === id);
  const saved = all.find((each) => each.id === id);
  if (isOne(saved))
    return { routine: draft ?? saved, before: saved, isSaved: true, isStart: false, folders };
  const fresh = empty();
  const before = { ...fresh, id: draft?.id ?? start?.id ?? fresh.id };
  const isStart = !draft && isOne(start);
  const routine = draft ?? (isOne(start) ? start : before);
  return { routine, before, isSaved: false, isStart, folders };
}

/** Reads the routine, and draws the builder when it is there. Only its first props count. */
export function Opening<R extends AnyRoutine>(p: {
  first: First;
  isOne: IsOne<R>;
  empty: () => R;
  onClose: () => void;
  /** Left out for lifts and swims. */
  routines?: RoutineServices<R>;
  children: (opened: Opened<R>) => ReactNode;
}) {
  const services = useServices();
  const usual = services.routines as unknown as RoutineServices<R>;
  const routines = p.routines ?? usual;
  const cardio = CARDIO ? services.cardioRoutines : null;
  const beside = (p.routines ? services.routines : cardio) as RoutineServices<AnyRoutine> | null;
  const [opened, setOpened] = useState<Opened<R> | "failed" | null>(null);
  const [tries, setTries] = useState(0);
  // Only what it was opened with counts. `added` comes later.
  const [{ first, isOne, empty }] = useState(p);
  useEffect(() => {
    let gone = false;
    read(routines, first, isOne, empty, beside).then(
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
  }, [first, isOne, empty, routines, beside, tries]);
  if (opened && opened !== "failed") return p.children(opened);
  return (
    <>
      <Bar title="" onClose={p.onClose} />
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
    </>
  );
}

/** The routine while it changes, and every way out of the builder. */
export function useEditor<R extends AnyRoutine>(
  navigation: NativeStackNavigationProp<LiftingStackParamList>,
  opened: Opened<R>,
  /** What is saved with the routine and isn't a part of it. */
  also?: { changed: boolean; save: () => Promise<void> },
  own?: RoutineServices<R>,
) {
  const { before, isSaved } = opened;
  const usual = useServices().routines as unknown as RoutineServices<R>;
  const routines = own ?? usual;
  const { show } = useToast();
  const [routine, setRoutine] = useState(opened.routine);
  const [nameless, setNameless] = useState(false);
  const [sheet, setSheet] = useState<"leave" | "delete" | "folder" | null>(null);
  /** How the screen goes, once nothing holds it any more. */
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const now = useRef(routine);
  /** While it saves, deletes or leaves, and after that. */
  const busy = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const change = useCallback(
    (part: Partial<R>) => {
      if (busy.current) return;
      now.current = { ...now.current, ...part };
      setRoutine(now.current);
      keep(routines, now.current);
    },
    [routines],
  );

  usePreventRemove(!leave && (!same(routine, before) || !!also?.changed), ({ data }) => {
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
    if (same(now.current, before) && !also?.changed) return goAway(navigation.goBack);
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
      if (also?.changed) await also.save();
    } catch (error) {
      failed("save the routine", error);
      busy.current = false;
      show("The routine couldn’t be saved. Try again.");
      return;
    }
    Keyboard.dismiss();
    goAway(() => {
      // A new one is on Train, also when it began in the ready-made ones
      if (isSaved) navigation.goBack();
      else navigation.popTo("Tabs");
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

  const setName = (name: string) => {
    setNameless(false);
    // A part of every routine, which TypeScript can't see for an open type
    change({ name } as Partial<R>);
  };
  const setFolder = (folder: string | null) => change({ folder } as Partial<R>);
  return {
    routine,
    isSaved,
    folders: [before.folder, ...opened.folders],
    now,
    field,
    scroll,
    nameless,
    sheet,
    setSheet,
    change,
    setName,
    setFolder,
    close,
    save,
    discard,
    remove,
  };
}

export function BuilderFrame<R extends AnyRoutine>(p: {
  editor: ReturnType<typeof useEditor<R>>;
  title: string;
  canSave: boolean;
  /** The folders that are offered besides those of the routines. */
  folders: string[];
  /** Under the bar, such as the color of the sport. */
  line?: ReactNode;
  onScroll?: (y: number) => void;
  room?: ViewStyle;
  /** While a row is dragged, the finger doesn't scroll the list. */
  held?: boolean;
  /** The other sheets. */
  after?: ReactNode;
  children: ReactNode;
}) {
  const { canSave } = p;
  const { routine, isSaved, sheet, setSheet, field, scroll, nameless, setName, setFolder } =
    p.editor;
  const { folders, close, save, discard, remove } = p.editor;
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboard();
  return (
    <>
      <Bar title={p.title} onClose={close}>
        <Press
          label="Save"
          disabled={!canSave}
          hitSlop={TOUCH_SLOP}
          onPress={() => void save()}
          style={{ ...styles.save, backgroundColor: colors.action, opacity: canSave ? 1 : 0.45 }}
        >
          <Text style={[styles.saveText, { color: colors.onAction }]}>Save</Text>
        </Press>
      </Bar>
      {p.line}
      <ScrollView
        ref={scroll}
        scrollEnabled={!p.held}
        scrollEventThrottle={16}
        onScroll={(e) => p.onScroll?.(e.nativeEvent.contentOffset.y)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.inside,
          { paddingBottom: 24 + (keyboard ? 0 : bottom) },
          p.room,
        ]}
      >
        <NameField ref={field} value={routine.name} onChange={setName} />
        {nameless && <Problem text={NO_NAME} />}
        {p.children}
        <Folders
          folder={routine.folder}
          others={[...folders, ...p.folders]}
          onChange={setFolder}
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
      {/* A message stands above the keyboard, not behind it */}
      <ToastSlot bottom={!keyboard} />
      <View testID="keyboard" style={{ height: keyboard }} />
      {p.after}
      <Sheet
        title={isSaved ? "Discard changes?" : "Discard this routine?"}
        open={sheet === "leave"}
        onClose={() => setSheet(null)}
        footer={
          // The safe one is at the bottom, as in every other question
          <>
            <Button
              kind="danger"
              label={isSaved ? "Discard changes" : "Discard routine"}
              onPress={() => void discard()}
            />
            <Button kind="soft" label="Keep editing" onPress={() => setSheet(null)} />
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
            <Button kind="danger" label="Delete" onPress={() => void remove()} />
            <Button kind="soft" label="Keep it" onPress={() => setSheet(null)} />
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
        <FolderField folder={routine.folder} onChange={setFolder} />
      </Sheet>
    </>
  );
}

function Bar(p: { title: string; onClose: () => void; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <Press label="Close" onPress={p.onClose} hitSlop={TOUCH_SLOP} style={styles.close}>
        <Icon name="x" />
      </Press>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {p.title}
      </Text>
      {p.children}
    </View>
  );
}

export function Problem({ text }: { text: string }) {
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

function Folders(p: {
  folder: string | null;
  others: (string | null)[];
  onChange: (folder: string | null) => void;
  onNew: () => void;
}) {
  const { colors } = useTheme();
  const names = new Set([...p.others, p.folder].filter((name) => name !== null));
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
  section: { marginTop: 26 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  delete: { marginTop: 26 },
});
