import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Routine } from "../core/routineTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { isEmptyName } from "../services/exercisesTypes";
import type { RoutineServices } from "../services/routinesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Bands } from "../ui/Bands";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { aboutMinutes } from "./Builder";
import { counted, Still } from "./BuilderRow";
import { DueCard } from "./DueCard";
import { NewRoutine } from "./NewRoutine";
import { YourPlan } from "./YourPlan";

type LiftRoutine = Extract<Routine, { sport: "lift" }>;
type Entry = { routine: LiftRoutine; name: string; isSaved: boolean; hasDraft: boolean };

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");
// The builder opens no other sport yet.
const isLift = (routine: Routine): routine is LiftRoutine => routine.sport === "lift";

/** Each routine once, and after the saved ones those that were never saved. */
async function read(routines: RoutineServices): Promise<Entry[]> {
  const [saved, drafts] = await Promise.all([routines.list(), routines.drafts()]);
  const isIn = (list: Routine[], { id }: Routine) => list.some((each) => each.id === id);
  const entry = (routine: LiftRoutine): Entry => ({
    routine,
    name: isEmptyName(routine.name) ? "New routine" : routine.name,
    isSaved: isIn(saved, routine),
    hasDraft: isIn(drafts, routine),
  });
  const unsaved = drafts.filter((draft) => !isIn(saved, draft));
  return [...saved, ...unsaved].filter(isLift).map(entry);
}

/** The folders by name, and what is in none at the end. */
function byFolder(entries: Entry[]): [folder: string | null, entries: Entry[]][] {
  const names = new Set(entries.flatMap(({ routine }) => routine.folder ?? []));
  const folders = [...[...names].sort((a, b) => a.localeCompare(b)), null];
  return folders.map((name) => [name, entries.filter(({ routine }) => routine.folder === name)]);
}

export function Train() {
  const { colors } = useTheme();
  const { routines, plan: plans } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const [entries, setEntries] = useState<Entry[] | "failed" | null>(null);
  const [tries, setTries] = useState(0);
  const [making, setMaking] = useState(false);
  const [menu, setMenu] = useState<Entry | null>(null);

  // The builder keeps every letter, so this reads nothing while it is in front
  useEffect(() => {
    if (!focused) return;
    let last = 0;
    const update = () => {
      const now = ++last;
      read(routines).then(
        (next) => {
          if (now === last) setEntries(next);
        },
        (error: unknown) => {
          failed("read the routines", error);
          if (now === last) setEntries("failed");
        },
      );
    };
    update();
    // The routines of a plan and their Undo only tell the plan
    const stops = [routines.onChange(update), plans.onChange(update)];
    return () => {
      last = -1;
      stops.forEach((stop) => stop());
    };
  }, [focused, routines, plans, tries]);

  const open = ({ routine }: Entry) => navigation.navigate("Builder", { routineId: routine.id });
  const remove = async ({ routine, isSaved }: Entry) => {
    let undo: () => Promise<void>;
    try {
      if (isSaved) ({ undo } = await routines.remove(routine.id));
      else {
        await routines.dropDraft(routine.id);
        undo = () => routines.keepDraft(routine);
      }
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
      <ScrollView>
        <View style={[styles.head, { backgroundColor: colors.now }]}>
          <View style={styles.bands}>
            <Bands height={114} />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.onNow }]}>
            Train
          </Text>
        </View>
        {entries && (
          <View style={styles.inside}>
            <YourPlan />
            <DueCard />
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
                      <Row
                        key={entry.routine.id}
                        entry={entry}
                        onOpen={() => open(entry)}
                        onMore={() => setMenu(entry)}
                      />
                    ))}
                  </View>
                ))}
              </>
            ) : (
              <View style={styles.few}>
                <Text style={[styles.text, { color: colors.ink }]}>You have no routines yet.</Text>
                <Button
                  kind="main"
                  icon="plus"
                  label="New routine"
                  onPress={() => setMaking(true)}
                />
              </View>
            )}
          </View>
        )}
      </ScrollView>
      <NewRoutine
        open={making}
        onClose={() => setMaking(false)}
        onPlans={() => navigation.navigate("Plans", { readyOnly: true })}
        onImport={() => navigation.navigate("ImportPlan")}
        onStart={(start, note) =>
          navigation.navigate("Builder", start && { start, ...(note && { note }) })
        }
      />
      <Sheet title={menu?.name ?? ""} open={menu !== null} onClose={() => setMenu(null)}>
        <Action icon="pencil" label="Change" onPress={fromMenu(open)} />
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

function Row(p: { entry: Entry; onOpen: () => void; onMore: () => void }) {
  const { colors } = useTheme();
  const { routine, name, hasDraft } = p.entry;
  const { exercises } = routine;
  const [first] = exercises;
  const text = hasDraft
    ? "Not saved yet."
    : `${counted(exercises.length, "exercise")}, ${aboutMinutes(exercises)}`;
  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      <Press label={`${name}, ${text}`} onPress={p.onOpen} scale={0.98} style={styles.open}>
        {first && <Still catalogId={first.catalogId} name={first.name} />}
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{text}</Text>
        </View>
      </Press>
      <Press label={`More for ${name}`} onPress={p.onMore} style={styles.more}>
        <Icon name="ellipsis" />
      </Press>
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
  inside: { paddingTop: 16, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  few: { gap: 16 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  top: {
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
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  open: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 82,
    paddingVertical: 9,
  },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  more: {
    width: 48,
    minHeight: 48,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
});
