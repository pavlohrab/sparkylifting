import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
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
import { ToastSlot, useToast } from "../ui/Toast";
import { Week } from "./Week";
import { counted } from "./BuilderRow";
import { CardioToday } from "./CardioToday";
import { readCardio } from "./cardioEntries";
import { useTaps } from "./ChangeSheets";
import { drawingOf, placeOf, planOf, sizeText } from "./poolWords";
import { TodayCard } from "./TodayCard";
import { type Entry, type LiftRoutine, RoutineRow } from "./TrainRow";
import { ShortSheet } from "./ShortSheet";
import { PLUS_ROOM, PLUS_TOP, StartPlus } from "./StartPlus";
import { StartSheets, useStart } from "./TrainWorkout";
import { useCardioRun } from "./useCardioRun";
import { useKept } from "./useKept";
import { useRunning } from "./useRunning";
import { WeekReviewRow } from "./WeekReview";
import { YourPlan } from "./YourPlan";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");
/** `worked`: there is a finished workout of any sport. */
type Read = { entries: Entry[]; swimming: boolean; worked: boolean };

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
  const past = await services.history
    .past(1, momentOf(new Date()).day)
    .catch((error: unknown) => failed("read the workouts", error));
  return { entries: all, swimming: !!settings?.on, worked: !!past?.entries.length };
}

const listed = (entries: Entry[] | "failed") =>
  entries === "failed"
    ? []
    : entries.flatMap((entry) => ("shows" in entry && entry.isSaved ? [entry.shows] : []));

/** What is in no folder first, so that it never looks like one of the last, and then the folders. */
function byFolder(entries: Entry[]): [folder: string | null, entries: Entry[]][] {
  const names = new Set(entries.flatMap(({ routine }) => routine.folder ?? []));
  const folders = [null, ...[...names].sort((a, b) => a.localeCompare(b))];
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
  const [worked, setWorked] = useState(false);
  /** Whether the big card has a workout to offer. `null` until it is read. */
  const [offers, setOffers] = useState<boolean | null>(null);
  const [tries, setTries] = useState(0);
  /** Counts the changes of what holds for today. */
  const [day, setDay] = useState(0);
  const [menu, setMenu] = useState<Entry | null>(null);
  const running = useRunning();
  const cardioRun = useCardioRun(false);
  const starting = useStart();
  const asPlanned = useKept();
  const start: typeof starting.start = async (routine, how) => {
    const keys = await asPlanned.keysFor(routine);
    await starting.start(routine, { ...(keys.length > 0 && { asPlanned: keys }), ...how });
  };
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
          setWorked(next.worked);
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

  // The app is often opened again on the next day with Train still in front
  const shownDay = useRef(momentOf(new Date()).day);
  useEffect(() => {
    const change = AppState.addEventListener("change", (state) => {
      const now = momentOf(new Date()).day;
      if (state !== "active" || now === shownDay.current) return;
      shownDay.current = now;
      setDay((n) => n + 1);
    });
    return () => change.remove();
  }, []);

  const open = ({ routine }: Entry) =>
    routine.sport === "cardio"
      ? navigation.navigate("CardioRoutine", { routineId: routine.id })
      : isPool(routine)
        ? navigation.navigate("PoolRoutine", { routineId: routine.id, sport: routine.sport })
        : navigation.navigate("Builder", { routineId: routine.id });
  const starter = (entry: Pick<Entry, "routine" | "isSaved"> & { waits?: boolean }) => {
    const { isSaved, routine } = entry;
    if (entry.waits) return undefined;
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
      <ScrollView ref={page} contentContainerStyle={styles.end}>
        <View style={[styles.head, { backgroundColor: colors.now }]}>
          <View style={styles.bands}>
            {/* So low that they end above the days of the week */}
            <Bands height={76} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.onNow }]}>
            Train
          </Text>
          {/* Before the first routine and workout there is no week to look back on */}
          {(entries === "failed" || !!entries?.length || worked) && (
            <Week onChanged={() => setDay((n) => n + 1)} />
          )}
        </View>
        {entries && (
          <View style={styles.inside}>
            <YourPlan
              key={`plan-${tries}`}
              day={day}
              asPlanned={asPlanned}
              onDay={() => setDay((n) => n + 1)}
              startFor={(routine) => {
                if (entries === "failed") return undefined;
                // A workout that is done again can be without a row below
                const entry = entries.find((each) => each.routine.id === routine.id);
                return starter(entry ?? { routine, isSaved: true });
              }}
              onOffer={setOffers}
              startCardio={(what, name) => {
                if (!isTooSoon()) void starting.startCardio(what, name);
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
                <Text
                  accessibilityRole="header"
                  style={[styles.heading, styles.top, { color: colors.ink }]}
                >
                  Routines
                </Text>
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
                {/* With the card of the last workout above, this isn't the big one */}
                {offers === false && (
                  <View testID="invite" style={[styles.invite, { backgroundColor: colors.now }]}>
                    <Svg width="100%" height="100%" viewBox="-20 0 200 120">
                      <BarSteel />
                      {BARBELL.flat().map((plate, i) => (
                        <Plate key={i} {...plate} />
                      ))}
                    </Svg>
                  </View>
                )}
                <Text style={[styles.text, { color: colors.ink }]}>You have no routines yet.</Text>
                <Button
                  kind={offers ? "soft" : "main"}
                  label="Ready-made routines"
                  onPress={() => navigation.navigate("Ready")}
                />
              </View>
            )}
          </View>
        )}
      </ScrollView>
      <ToastSlot keep={PLUS_TOP} />
      <StartPlus
        swimming={swimming}
        startLift={starting.startLift}
        startPool={starting.startPool}
        whenFree={starting.whenFree}
      />
      <StartSheets starting={starting} onOther={() => navigation.navigate("Ready")} />
      <ShortSheet routine={short} onClose={() => setShort(null)} start={start} />
      <Sheet title={menu?.name ?? ""} open={menu !== null} onClose={() => setMenu(null)}>
        <Action icon="pencil" label="Edit" onPress={fromMenu(open)} />
        {menu && menu.routine.sport !== "cardio" && starter(menu) && (
          <Action
            icon="timer"
            label={isPool(menu.routine) ? "Light parts only" : "I have less time"}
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
  top: { marginTop: 24 },
  end: { paddingBottom: PLUS_ROOM },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  folder: { marginTop: 12 },
  folderName: { flexDirection: "row", alignItems: "center", gap: 6 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
});
