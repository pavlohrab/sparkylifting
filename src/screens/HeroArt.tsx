/** What the first card of Train draws: the number to load, and the bar, the thing or the swimmer. */
import { Image } from "expo-image";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInRight, useReducedMotion } from "react-native-reanimated";
import { still } from "../catalog/media";
import { byId } from "../catalog/types";
import { gearOf } from "../core/gear";
import { platesPerSide } from "../core/plates";
import { FONT, SIZE, useTheme, PAPER } from "../theme";
import { Gear, PLATES } from "../ui/Gear";
import { PoolFigure } from "../ui/PoolFigure";
import type { Drawing } from "./poolWords";
import { LARGE_TEXT } from "./TrainRow";

export type HeroArt =
  | { kind: "lift"; catalogId: string; kg: number }
  | { kind: "pool"; drawing: Drawing; meters: number };

export function Art({ art }: { art: HeroArt }) {
  if (art.kind === "pool") {
    const { part, lowHands, alone } = art.drawing;
    return (
      <View style={styles.beside}>
        {art.meters > 0 && <Big value={art.meters.toLocaleString("en")} unit="m" />}
        <View style={styles.pool}>
          <PoolFigure part={part} lowHands={lowHands} alone={alone} moving={false} large bare />
        </View>
      </View>
    );
  }
  const { catalogId, kg } = art;
  // Without a weight there is no number and no bar, so the picture fills their place
  if (!kg) {
    return (
      <View style={styles.tile}>
        <Image
          source={still(catalogId)}
          contentFit="contain"
          accessible={false}
          style={styles.picture}
        />
      </View>
    );
  }
  return <Load catalogId={catalogId} kg={kg} />;
}

function Big({ value, unit }: { value: string; unit: string }) {
  const { colors } = useTheme();
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  return (
    <Text
      style={[styles.big, isLarge && styles.smaller, { color: colors.onNow }]}
      maxFontSizeMultiplier={1}
    >
      {value}
      <Text style={styles.unit}> {unit}</Text>
    </Text>
  );
}

function Load({ catalogId, kg }: { catalogId: string; kg: number }) {
  const { colors } = useTheme();
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const exercise = byId(catalogId);
  const kind = exercise ? gearOf(exercise) : null;
  const sides = kind === "bar" ? platesPerSide(kg) : null;
  const plates = sides && !sides.leftoverKg ? (sides.plates as (keyof typeof PLATES)[]) : null;
  if (!plates) {
    return (
      <View style={styles.beside}>
        <Big value={`${kg}`} unit="kg" />
        {kind && <Gear kind={kind} still={186} />}
      </View>
    );
  }
  const listed =
    plates.length > 1 ? `${plates.slice(0, -1).join(", ")} and ${plates.at(-1)}` : plates[0];
  return (
    <View>
      <Big value={`${kg}`} unit="kg" />
      <Text style={[styles.sub, { color: colors.onNow2 }]}>
        {plates.length ? `${listed} kg on each side` : "Just the bar"}
      </Text>
      {!isLarge && <Bar plates={plates} />}
    </View>
  );
}

/** The right end of the bar, which runs off both edges. */
function Bar({ plates }: { plates: (keyof typeof PLATES)[] }) {
  const reduced = useReducedMotion();
  return (
    <View
      style={styles.bar}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.shaft} />
      <View style={styles.end} />
      <View style={styles.plates}>
        {plates.map((kg, i) => {
          const [color, size, ink] = PLATES[kg];
          const look = { backgroundColor: color, height: size * 2, width: 17 + size * 0.24 };
          return (
            <Animated.View
              key={i}
              entering={reduced ? undefined : FadeInRight.delay(i * 70)}
              style={[styles.plate, look]}
            >
              <Text style={[styles.mark, { color: ink }]} maxFontSizeMultiplier={1}>
                {kg}
              </Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  beside: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  big: { flexGrow: 1, fontFamily: FONT.bold, fontSize: 68, letterSpacing: -3.4 },
  smaller: { fontSize: 54 },
  unit: { fontSize: SIZE.text, letterSpacing: 0 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  // The pictures are drawn on white, also in dark
  tile: { height: 208, padding: 8, borderRadius: 16, backgroundColor: "#fff" },
  picture: { flex: 1, filter: PAPER },
  pool: { width: 160 },
  bar: { height: 112, marginTop: 8, marginHorizontal: -SIZE.gutter, justifyContent: "center" },
  // The steel keeps its colors in both themes
  shaft: { position: "absolute", left: 0, right: 0, height: 10, backgroundColor: "#8d8a80" },
  end: { position: "absolute", right: 0, width: 52, height: 20, backgroundColor: "#6d6a61" },
  plates: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-end", right: 40 },
  plate: {
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  mark: {
    width: 60,
    textAlign: "center",
    fontFamily: FONT.bold,
    fontSize: 14,
    transform: [{ rotate: "90deg" }],
  },
});
