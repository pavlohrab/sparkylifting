import { StyleSheet, Text, View } from "react-native";
import type { PoolPartId } from "../core/poolTypes";
import type { PoolRoutine, Routine } from "../core/routineTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { aboutMinutes } from "./Builder";
import { counted, Still } from "./BuilderRow";
import { Figure } from "./PoolPartRow";

export type LiftRoutine = Extract<Routine, { sport: "lift" }>;
type About = { name: string; isSaved: boolean; hasDraft: boolean };
/** `size`: how far and how long a swim is today. `drawing`: a part of it, if anything is left. */
export type Entry = About &
  (
    | { routine: LiftRoutine }
    | {
        routine: PoolRoutine;
        size: string;
        drawing: { part: PoolPartId; lowHands: boolean } | null;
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
  const { name, hasDraft } = p.entry;
  const text = hasDraft ? "Not saved yet." : sizeOf(p.entry);
  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      <Press label={`${name}, ${text}`} onPress={p.onOpen} scale={0.98} style={styles.open}>
        <Picture entry={p.entry} />
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{text}</Text>
        </View>
      </Press>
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
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
