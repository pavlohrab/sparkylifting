import { StyleSheet, Text, View } from "react-native";
import { Path, Svg } from "react-native-svg";
import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BODY } from "./bodyPaths";
import { Press } from "./Press";
import { Wave } from "./Wave";

type Side = keyof typeof BODY;

/** The side that shows a muscle best, where the front isn't it. */
const BEHIND: readonly Muscle[] = [
  "triceps",
  "lats",
  "upper-back",
  "rear-delts",
  "glutes",
  "hamstrings",
  "calves",
];
/** Muscles without a region of their own are shown by the one they lie in. */
const LIES_IN: Partial<Record<Muscle, Muscle>> = {
  "side-delts": "front-delts",
  "rotator-cuff": "rear-delts",
};
const PIPS = 10;

/** A piece of the body around one muscle. The paths have only points, so their ends bound them. */
function cropOf(muscle: Muscle): { side: Side; region: Muscle; viewBox: string } | null {
  const region = LIES_IN[muscle] ?? muscle;
  const first: Side = BEHIND.includes(muscle) || muscle === "rotator-cuff" ? "back" : "front";
  const other: Side = first === "front" ? "back" : "front";
  const side = BODY[first].muscles[region] ? first : other;
  const d = BODY[side].muscles[region];
  if (!d) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const part of d.split("M").slice(1)) {
    const [x = 0, y = 0, ...steps] = (part.match(/-?[\d.]+/g) ?? []).map(Number);
    // In a path, the points of a curve count from where it starts.
    let [fromX, fromY] = [x, y];
    xs.push(x);
    ys.push(y);
    for (let i = 4; i < steps.length; i += 6) {
      fromX += steps[i] ?? 0;
      fromY += steps[i + 1] ?? 0;
      xs.push(fromX);
      ys.push(fromY);
    }
  }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const height = Math.max(y1 - y0, (x1 - x0) * 0.72) * 1.35;
  const width = height * 1.32;
  const viewBox = `${(x0 + x1 - width) / 2} ${(y0 + y1 - height) / 2} ${width} ${height}`;
  return { side, region, viewBox };
}

/** One muscle of the week: how many sets it got, out of the goal, and what the pool used of it. */
export function MuscleTile({
  muscle,
  sets,
  goal,
  pool,
  onPress,
}: {
  muscle: Muscle;
  sets: number;
  goal: number;
  /** How much the pool used it, such as "Some". */
  pool?: string;
  onPress: (muscle: Muscle) => void;
}) {
  const { dark, colors } = useTheme();
  const full = sets >= goal;
  // The goal color is light in both themes.
  const ink = full && dark ? colors.bg : colors.ink;
  const crop = cropOf(muscle);
  const on = Math.round(Math.min(sets / goal, 1) * PIPS);
  return (
    <Press
      label={`${MUSCLE_NAME[muscle]}, ${sets} of ${goal} sets${pool ? ", also used in the pool" : ""}`}
      onPress={() => onPress(muscle)}
      style={{ ...styles.tile, backgroundColor: full ? colors.goal : colors.soft }}
    >
      {crop && (
        <Svg width="100%" height={80} viewBox={crop.viewBox} preserveAspectRatio="xMidYMid slice">
          {[BODY[crop.side].outline, BODY[crop.side].rest].map((d) => (
            <Path key={d} d={d} fill={colors.soft2} />
          ))}
          {(Object.entries(BODY[crop.side].muscles) as [Muscle, string][]).map(([name, d]) => (
            <Path
              key={name}
              d={d}
              stroke={full ? colors.goal : colors.soft}
              strokeWidth={1.4}
              fill={name !== crop.region ? colors.soft2 : sets ? colors.mus : colors.ink2}
              fillOpacity={name === crop.region && !sets ? 0.4 : 1}
            />
          ))}
        </Svg>
      )}
      <View style={styles.title}>
        <Text style={[styles.name, { color: ink }]}>{MUSCLE_NAME[muscle]}</Text>
        {pool && <Wave color={ink} />}
      </View>
      <Text style={[styles.sub, { color: full ? ink : colors.ink2 }]}>
        {full ? "Goal reached" : `${sets} of ${goal}`}
      </Text>
      {pool && !sets && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>{pool} in the pool</Text>
      )}
      <View style={styles.pips}>
        {Array.from({ length: PIPS }, (_, i) => (
          <View
            key={i}
            style={[
              styles.pip,
              { backgroundColor: i >= on ? colors.soft2 : full ? ink : colors.mus },
            ]}
          />
        ))}
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: "48.5%",
    minHeight: SIZE.button,
    padding: 10,
    borderRadius: SIZE.sheetRadius,
    overflow: "hidden",
  },
  title: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 5 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.small },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  pips: { flexDirection: "row", gap: 2, marginTop: 6 },
  pip: { flex: 1, height: 6, borderRadius: 2 },
});
