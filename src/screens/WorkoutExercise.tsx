import { StyleSheet, Text, View } from "react-native";
import { isHelp } from "../core/assisted";
import { easier, lighterKg } from "../core/loads";
import type { RoutineExercise } from "../core/routineTypes";
import type { LiveExercise, LiveSet } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Button } from "../ui/Button";
import { SetTable, type Typing } from "../ui/SetTable";
import { Still } from "./BuilderRow";
import { clock } from "./words";

type Props = {
  exercise: LiveExercise;
  /** The sets where you do as many reps as you can. */
  orMore?: boolean[] | undefined;
  /** As it was at the start. */
  planned: RoutineExercise | undefined;
  reason: string;
  nextId: string | undefined;
  onOpen: () => void;
  onWhy: () => void;
  /** The menu of the exercise. */
  onOptions: () => void;
  /** A tap on the number of a set. */
  onSet: (set: LiveSet) => void;
  /** Only for a lift that is lighter after a long break. */
  onAsPlanned: (() => void) | undefined;
  onTick: (set: LiveSet) => void;
  onAddSet: () => void;
  /** These open sets get this weight. */
  onLighter: (setIds: string[], kg: number) => void;
  /** The sets after which the person keeps the weight. */
  kept: string[] | undefined;
  onKeep: (setId: string) => void;
  typing: Typing;
};

/**
 * After a set with fewer reps than the range, a lighter weight for the working sets that are left.
 * `null` when there is none, and for a program, which has its own rules.
 */
function lighterFor({ key, stepKg, sets }: LiveExercise, planned: RoutineExercise | undefined) {
  if (!planned || planned.program || planned.timed) return null;
  const working = sets.filter((set) => !set.warmup);
  let done: LiveSet | undefined;
  for (const set of working) {
    if (set.completedAt !== null && set.completedAt >= (done?.completedAt ?? "")) done = set;
  }
  if (!done || done.reps === null || done.reps >= planned.repsMin) return null;
  const e = { catalogId: key, stepKg };
  const kg = lighterKg(e, done.kg);
  if (kg === done.kg) return null;
  const left = working.filter(
    (set) => set.completedAt === null && easier(e, set.kg, kg) !== set.kg,
  );
  if (left.length === 0) return null;
  return { after: done.id, kg, setIds: left.map((set) => set.id), help: isHelp(key) };
}

/** "Rest 2:00, 8 to 12 reps" */
function scheme({ restSeconds, program, timed, repsMin, repsMax }: RoutineExercise): string {
  const rest = `Rest ${clock(restSeconds)}`;
  if (program) return rest;
  const range = repsMin === repsMax ? `${repsMin}` : `${repsMin} to ${repsMax}`;
  return `${rest}, ${range} ${timed ? "seconds" : "reps"}`;
}

export function WorkoutExercise(p: Props) {
  const { colors } = useTheme();
  const { exercise, planned } = p;
  const offer = lighterFor(exercise, planned);
  const { name, supersetGroup } = exercise;
  const sub = [planned && scheme(planned), supersetGroup !== null && "Superset"];
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Press
          label={`How to do ${name}`}
          onPress={p.onOpen}
          scale={0.98}
          style={{ ...styles.head, ...styles.grow }}
        >
          <Still catalogId={planned?.catalogId ?? null} name={name} />
          <View style={styles.grow}>
            <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
            <Text style={[styles.sub, { color: colors.ink2 }]}>
              {sub.filter(Boolean).join(", ")}
            </Text>
          </View>
        </Press>
        <Press label={`Options for ${name}`} onPress={p.onOptions} style={styles.options}>
          <Icon name="ellipsis" />
        </Press>
      </View>
      {p.reason !== "" && (
        <Press
          label={p.reason}
          onPress={p.onWhy}
          scale={0.98}
          style={{ ...styles.why, backgroundColor: colors.soft }}
        >
          <Icon name="info" size={18} />
          <Text style={[styles.reason, { color: colors.ink }]}>{p.reason}</Text>
        </Press>
      )}
      <SetTable
        exercise={exercise}
        orMore={p.orMore}
        nextId={p.nextId}
        onTick={p.onTick}
        onSet={p.onSet}
        typing={p.typing}
      />
      {offer && !p.kept?.includes(offer.after) && (
        <View style={[styles.offer, { backgroundColor: colors.amberSoft }]}>
          <Text style={[styles.name, { color: colors.ink }]}>
            {offer.help ? "That was hard." : "That was heavy."}
          </Text>
          <Text style={[styles.offerText, { color: colors.ink }]}>
            {`Use ${offer.kg} kg${offer.help ? " of help" : ""} for the sets that are left?`}
          </Text>
          <Button
            kind="main"
            label={`Use ${offer.kg} kg`}
            onPress={() => p.onLighter(offer.setIds, offer.kg)}
          />
          <Button
            kind="soft"
            label={offer.help ? "Keep the help" : "Keep the weight"}
            onPress={() => p.onKeep(offer.after)}
          />
        </View>
      )}
      <View style={styles.add}>
        {/* The name is for a screen reader, which hears one button for each exercise */}
        <Press label={`Add set to ${name}`} onPress={p.onAddSet} style={styles.addSet}>
          <Icon name="plus" size={18} />
          <Text style={[styles.button, { color: colors.ink }]}>Add set</Text>
        </Press>
        {/* Under the sets, so that they don't move when it goes away with the last tick */}
        {p.onAsPlanned && (
          <Press
            label={`Do ${name} as planned`}
            onPress={p.onAsPlanned}
            style={{ ...styles.planned, backgroundColor: colors.soft }}
          >
            <Text style={[styles.button, { color: colors.ink }]}>Do as planned</Text>
          </Press>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 16, gap: 8 },
  top: { flexDirection: "row", alignItems: "center", gap: 4 },
  options: {
    width: SIZE.button,
    height: SIZE.button,
    alignItems: "center",
    justifyContent: "center",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  why: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: SIZE.button,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  reason: { flex: 1, fontFamily: FONT.medium, fontSize: 15 },
  offerText: { fontFamily: FONT.medium, fontSize: 15 },
  planned: {
    justifyContent: "center",
    minHeight: SIZE.button,
    paddingHorizontal: 18,
    borderRadius: SIZE.buttonRadius,
  },
  button: { fontFamily: FONT.bold, fontSize: SIZE.text },
  offer: { gap: 6, padding: 12, borderRadius: 18 },
  add: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  addSet: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: SIZE.button },
});
