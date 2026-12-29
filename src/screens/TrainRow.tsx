import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { CardioRoutine, PoolRoutine, Routine } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { aboutMinutes } from "./Builder";
import { counted, Still } from "./BuilderRow";
import { MACHINES } from "./cardioNames";
import { Pic } from "./Pic";
import { Figure } from "./PoolPartRow";
import type { Drawing } from "./poolWords";
import { LARGE_TEXT } from "./words";

export type LiftRoutine = Extract<Routine, { sport: "lift" }>;
type About = { name: string; isSaved: boolean; hasDraft: boolean };
/** `size`: how far and how long a swim is today. */
export type Entry = About &
  (
    | { routine: LiftRoutine }
    /** `waits`: `size` says why it can't be started yet. */
    | { routine: PoolRoutine; size: string; drawing: Drawing | null; waits?: boolean }
    /** `shows`: the workout that Start begins today. */
    /** `line`: why it is easier today. `why`: why it is another one than last time. */
    | {
        routine: CardioRoutine;
        size: string;
        shows: string;
        waits?: boolean;
        line?: string;
        why?: string;
      }
  );

/** A routine on Train. */
export function RoutineRow(p: {
  entry: Entry;
  onOpen: () => void;
  onMore: () => void;
  onStart: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const { name, hasDraft } = p.entry;
  const text = hasDraft ? "Not saved yet." : sizeOf(p.entry);
  const waits = "waits" in p.entry && p.entry.waits;
  const line = !hasDraft && "line" in p.entry && p.entry.line;
  return (
    <View style={[styles.row, isLarge && styles.wraps, { borderColor: colors.line }]}>
      <Press
        label={[name, text, line].filter(Boolean).join(", ")}
        onPress={p.onOpen}
        scale={0.98}
        style={isLarge ? { ...styles.open, ...styles.alone } : styles.open}
      >
        <Pic>
          <Picture entry={p.entry} />
        </Pic>
        <View style={[styles.grow, isLarge && styles.wide]}>
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.sub, { color: waits && !hasDraft ? colors.redInk : colors.ink2 }]}>
            {text}
          </Text>
          {!!line && <Text style={[styles.sub, { color: colors.ink2 }]}>{line}</Text>}
        </View>
      </Press>
      {/* Its place stays while another workout runs, so the rows don’t jump */}
      {!p.onStart && p.entry.isSaved && <View style={styles.gap} />}
      {p.onStart && (
        <Press
          label={`Start ${name}`}
          onPress={p.onStart}
          style={{ ...styles.start, backgroundColor: colors.soft }}
        >
          <Text style={[styles.startText, { color: colors.ink }]}>Start</Text>
        </Press>
      )}
      <Press label={`More for ${name}`} onPress={p.onMore} style={styles.more}>
        <Icon name="ellipsis" />
      </Press>
    </View>
  );
}

function sizeOf(entry: Entry): string {
  if ("size" in entry) return entry.size;
  const { exercises } = entry.routine;
  return `${counted(exercises.length, "exercise")}, ${aboutMinutes(exercises)}`;
}

function Picture({ entry }: { entry: Entry }) {
  if ("shows" in entry) {
    const { machine } = entry.routine;
    return <Still catalogId={MACHINES[machine].catalogId} name={entry.name} />;
  }
  if ("size" in entry) return entry.drawing && <Figure {...entry.drawing} moving={false} />;
  const [first] = entry.routine.exercises;
  return first ? <Still catalogId={first.catalogId} name={first.name} /> : null;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  open: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 82,
    paddingVertical: 9,
  },
  start: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: SIZE.buttonRadius,
  },
  startText: { fontFamily: FONT.bold, fontSize: SIZE.text },
  more: {
    width: 48,
    minHeight: 48,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  gap: { width: 72 },
  grow: { flex: 1 },
  wraps: { flexWrap: "wrap", justifyContent: "flex-end", paddingBottom: 9 },
  alone: { flex: 0, width: "100%", flexWrap: "wrap" },
  wide: { minWidth: 200 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
