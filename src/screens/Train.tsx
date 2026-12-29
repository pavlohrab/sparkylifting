import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { waitText } from "../core/poolReady";
import { type AnyRoutine, isPool, type Routine } from "../core/routineTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { isEmptyName } from "../services/exercisesTypes";
import type { RoutineServices } from "../services/routinesTypes";
import { type LiftingServices, useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Svg } from "react-native-svg";
import { Bands } from "../ui/Bands";
import { BARBELL, BarSteel, Plate } from "../ui/Gear";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { Week } from "./Week";
import { counted } from "./BuilderRow";
import { EmptyStart } from "./EmptyStart";
import { CardioToday } from "./CardioToday";
import { readCardio } from "./cardioEntries";
import { useTaps } from "./ChangeSheets";
import { NewRoutine } from "./NewRoutine";
import { drawingOf, placeOf, planOf, sizeText } from "./poolWords";
import { TodayCard } from "./TodayCard";
import { type Entry, type LiftRoutine, RoutineRow } from "./TrainRow";
import { ShortSheet, TodayStarts } from "./TrainToday";
import { StartSheets, useStart } from "./TrainWorkout";
import { useCardioRun } from "./useCardioRun";
import { useKept } from "./useKept";
import { useRunning } from "./useRunning";
import { WeekReviewRow } from "./WeekReview";
import { YourPlan } from "./YourPlan";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");
type Read = { entries: Entry[]; swimming: boolean };

/** Each routine once, and after the saved ones those that were never saved. */
async function read(services: LiftingServices): Promise<Read> {
  const { routines, swims } = services;
  const [saved, drafts, settings] = await Promise.all([
    routines.list(),
    routines.drafts(),
    swims.settings().catch((error: unknown) => failed("read the swim settings", error)),
  ]);
  const isIn = (list: Routine[], { id }: Routine) => list.some((each) => each.id === id);
  const entry = async (routine: Routine): Promise<Entry[]> => {
    const about = {
      name: isEmptyName(routine.name) ? "New routine" : routine.name,
      isSaved: isIn(saved, routine),
      hasDraft: isIn(drafts, routine),
    };
    if (!isPool(routine)) return [{ ...about, routine }];
    // With swimming off, a pool routine is as if it weren't there
    if (!settings?.on) return [];
    const plan = planOf(routine.parts, placeOf(routine));
    const today = momentOf(new Date()).day;
    try {
      const [rows, swimmer] = await Promise.all([swims.show(plan, today), swims.swimmer(today)]);
      const drawing = drawingOf(rows, swimmer, placeOf(routine));
      const wait = waitText(routine, swimmer.body, swimmer.comeback);
      const size = wait || sizeText(rows, settings.pace);
      return [{ ...about, routine, size, drawing, waits: wait !== "" }];
    } catch (error) {
      failed("show a pool routine for today", error);
      const size = counted(routine.parts.length, "part");
      return [{ ...about, routine, size, drawing: null }];
    }
  };
  const unsaved = drafts.filter((draft) => !isIn(saved, draft));
  const entries = await Promise.all([...saved, ...unsaved].map(entry));
  const all = [...entries.flat(), ...(await readCardio(services))];
  return { entries: all, swimming: !!settings?.on };
}

const listed = (entries: Entry[] | "failed") =>
  entries === "failed"
    ? []
    : entries.flatMap((entry) => ("shows" in entry && entry.isSaved ? [entry.shows] : []));

/** The folders by name, and what is in none at the end. */
function byFolder(entries: Entry[]): [folder: string | null, entries: Entry[]][] {
  const names = new Set(entries.flatMap(({ routine }) => routine.folder ?? []));
  const folders = [...[...names].sort((a, b) => a.localeCompare(b)), null];
  return folders.map((name) => [name, entries.filter(({ routine }) => routine.folder === name)]);
}

export function Train() {
  const { colors } = useTheme();
  const services = useServices();
  const { routines, cardioRoutines, plan: plans } = services;
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const [entries, setEntries] = useState<Entry[] | "failed" | null>(null);
  const [swimming, setSwimming] = useState(false);
  const [tries, setTries] = useState(0);
  /** Counts the changes of what holds for today. */
  const [day, setDay] = useState(0);
  const [making, setMaking] = useState(false);
  const [menu, setMenu] = useState<Entry | null>(null);
  const running = useRunning();
  const cardioRun = useCardioRun(false);
  const starting = useStart();
  const asPlanned = useKept();
  const start: typeof starting.start = async (routine, how) => {
    const keys = await asPlanned.keysFor(routine);
    await starting.start(routine, { ...(keys.length > 0 && { asPlanned: keys }), ...how });
  };
  const [other, setOther] = useState(false);
  const [short, setShort] = useState<LiftRoutine | null>(null);
  const page = useRef<ScrollViewInstance>(null);
  // A card above goes with its button, and a Start moves to where the second quick tap lands
  const { wait, isTooSoon } = useTaps();
  const runningId = running?.session.id ?? cardioRun?.running.uid;

  // A start can be far down the list, and the way back shows Train from its top
  useEffect(() => {
    if (runningId) page.current?.scrollTo({ y: 0, animated: false });
  }, [runningId]);

  // The builder keeps every letter, so this reads nothing while it is in front
  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const update = () => {
      const now = ++last;
      read(services).then(
        (next) => {
          if (now !== last) return;
          setEntries(next.entries);
          setSwimming(next.swimming);
        },
        (error: unknown) => {
          failed("read the routines", error);
          if (now === last) setEntries("failed");
        },
      );
    };
    update();
    // The routines of a plan and their Undo only tell the plan
    const stops = [routines, cardioRoutines, plans].map((each) => each.onChange(update));
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
    };
  }, [focused, services, routines, cardioRoutines, plans, tries, day]);

  const open = ({ routine }: Entry) =>
    routine.sport === "cardio"
      ? navigation.navigate("CardioRoutine", { routineId: routine.id })
      : isPool(routine)
        ? navigation.navigate("PoolRoutine", { routineId: routine.id, sport: routine.sport })
        : navigation.navigate("Builder", { routineId: routine.id });
  const starter = (entry: Entry) => {
    const { isSaved, routine } = entry;
    if ("waits" in entry && entry.waits) return undefined;
    const isFree = !running && !cardioRun && isSaved;
    if (!isFree || !hasWork(routine)) return undefined;
    return () => {
      if (isTooSoon()) return;
      if (routine.sport !== "cardio") return void start(routine);
      const { machine, workout, name } = routine;
      const what = workout ? { id: workout } : { machine };
      void starting.startCardio(isEmptyName(name) ? what : { ...what, name }, name);
    };
  };
  const remove = async ({ routine, isSaved }: Entry) => {
    let undo: () => Promise<void>;
    const from = <R extends AnyRoutine>(own: RoutineServices<R>, gone: R) =>
      isSaved
        ? own.remove(gone.id)
        : own.dropDraft(gone.id).then(() => ({ undo: () => own.keepDraft(gone) }));
    try {
      ({ undo } = await (routine.sport === "cardio"
        ? from(cardioRoutines, routine)
        : from(routines, routine)));
    } catch (error) {
      failed("delete the routine", error);
      show("The routine couldn’t be deleted. Try again.");
      return;
    }
    show("Routine deleted.", {
      undo: () =>
        void undo().catch((error: unknown) => {
          failed("bring the routine back", error);
          show("The routine couldn’t be brought back.");
        }),
    });
  };
  /** The sheet goes first. */
  const fromMenu = (what: (entry: Entry) => void) => () => {
    setMenu(null);
    if (menu) what(menu);
  };

  return (
    <Screen top="now">
      <ScrollView ref={page}>
        <View style={[styles.head, { backgroundColor: colors.now }]}>
          <View style={styles.bands}>
            <Bands height={114} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.onNow }]}>
            Train
          </Text>
          {/* Before the first routine there is no week to look back on */}
          {(entries === "failed" || entries?.length !== 0) && <Week />}
        </View>
        {entries && (
          <View style={styles.inside}>
            <YourPlan
              key={`plan-${tries}`}
              asPlanned={asPlanned}
              onDay={() => setDay((n) => n + 1)}
              startFor={(id) => {
                if (entries === "failed") return undefined;
                const entry = entries.find(({ routine }) => routine.id === id);
                return entry && starter(entry);
              }}
            />
            <TodayCard key={`card-${tries}`} onTaken={wait} />
            {!running && !cardioRun && (
              <CardioToday start={starting.startCardio} listed={listed(entries)} />
            )}
            <WeekReviewRow key={`review-${tries}`} today={momentOf(new Date()).day} />
            {entries === "failed" ? (
              <View style={styles.few}>
                <Text style={[styles.text, { color: colors.redInk }]}>
                  The routines couldn’t be opened.
                </Text>
                <Button kind="soft" label="Try again" onPress={() => setTries(tries + 1)} />
              </View>
            ) : entries.length ? (
              <>
                <View style={styles.top}>
                  <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
                    Routines
                  </Text>
                  <Button
                    kind="soft"
                    icon="plus"
                    label="New routine"
                    onPress={() => setMaking(true)}
                  />
                </View>
                {byFolder(entries).map(([folder, inside]) => (
                  <View key={folder ?? ""} style={styles.folder}>
                    {folder !== null && <Folder name={folder} />}
                    {inside.map((entry) => (
                      <RoutineRow
                        key={entry.routine.id}
                        entry={entry}
                        onOpen={() => open(entry)}
                        onMore={() => setMenu(entry)}
                        onStart={starter(entry)}
                      />
                    ))}
                  </View>
                ))}
              </>
            ) : (
              <View style={styles.few}>
                <View style={[styles.invite, { backgroundColor: colors.now }]}>
                  <Svg width="100%" height="100%" viewBox="-20 0 200 120">
                    <BarSteel />
                    {BARBELL.flat().map((plate, i) => (
                      <Plate key={i} {...plate} />
                    ))}
                  </Svg>
                </View>
                <Text style={[styles.text, { color: colors.ink }]}>You have no routines yet.</Text>
                <Button
                  kind="main"
                  label="Ready-made plans"
                  onPress={() => navigation.navigate("Plans", { readyOnly: true })}
                />
                <Button
                  kind="soft"
                  icon="plus"
                  label="New routine"
                  onPress={() => setMaking(true)}
                />
              </View>
            )}
            <TodayStarts
              open={other}
              setOpen={setOther}
              start={start}
              onDay={() => setTries((n) => n + 1)}
            />
            <EmptyStart swimming={swimming} />
          </View>
        )}
      </ScrollView>
      <NewRoutine
        open={making}
        onClose={() => setMaking(false)}
        onPlans={() => navigation.navigate("Plans", { readyOnly: true })}
        onImport={() => navigation.navigate("ImportPlan")}
        onImportHevy={() => navigation.navigate("ImportHevy")}
        onCardio={(machine) => navigation.navigate("CardioRoutine", { machine })}
        onPool={
          swimming
            ? (sport, start) =>
                navigation.navigate("PoolRoutine", { sport, ...(start && { start }) })
            : undefined
        }
        onStart={(start, note) =>
          navigation.navigate("Builder", start && { start, ...(note && { note }) })
        }
      />
      <StartSheets starting={starting} onOther={() => setOther(true)} />
      <ShortSheet routine={short} onClose={() => setShort(null)} start={start} />
      <Sheet title={menu?.name ?? ""} open={menu !== null} onClose={() => setMenu(null)}>
        <Action icon="pencil" label="Edit" onPress={fromMenu(open)} />
        {menu && menu.routine.sport !== "cardio" && starter(menu) && (
          <Action
            icon="timer"
            label={isPool(menu.routine) ? "Easy parts only" : "I have less time"}
            onPress={fromMenu(({ routine }) => {
              if (isPool(routine)) void start(routine, { easy: true });
              else if (routine.sport === "lift") setShort(routine);
            })}
          />
        )}
        <Action
          icon="delete"
          label="Delete"
          danger
          onPress={fromMenu((entry) => void remove(entry))}
        />
      </Sheet>
    </Screen>
  );
}

const hasWork = (routine: AnyRoutine) =>
  routine.sport === "cardio" || (isPool(routine) ? routine.parts : routine.exercises).length > 0;

function Folder({ name }: { name: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.folderName}>
      <Icon name="folder" size={18} color={colors.ink2} />
      <Text accessibilityRole="header" style={[styles.sub, styles.grow, { color: colors.ink2 }]}>
        {name}
      </Text>
    </View>
  );
}

function Action(p: { icon: IconName; label: string; danger?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const color = p.danger ? colors.redInk : colors.ink;
  return (
    <Press label={p.label} onPress={p.onPress} style={styles.action}>
      <Icon name={p.icon} color={color} />
      <Text style={[styles.name, styles.grow, { color }]}>{p.label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { paddingVertical: 12, paddingHorizontal: SIZE.gutter, overflow: "hidden" },
  bands: { position: "absolute", top: 0, right: 0 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  inside: { paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  invite: { marginHorizontal: -SIZE.gutter, aspectRatio: 200 / 100 },
  few: { gap: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  top: {
    marginTop: 24,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  folder: { marginTop: 12 },
  folderName: { flexDirection: "row", alignItems: "center", gap: 6 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
});
