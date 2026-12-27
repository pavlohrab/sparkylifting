import { StyleSheet, View } from "react-native";
import { G, Rect, Svg, Text } from "react-native-svg";
import { FONT } from "../theme";
import { Bands } from "./Bands";

// The barbell is loaded with 102.5 kg, drawn in a box of 160 by 120.
const STEEL = "#85888d";
const SLEEVE = "#5f6267";
const RING = "rgba(0,0,0,.28)";
const PLATES = [
  { kg: 25, x: 116, width: 17.02, height: 102.6, color: "#d5281c", ink: "#fff" },
  { kg: 15, x: 135.52, width: 15.98, height: 87.4, color: "#f2c51d", ink: "#12161c" },
  { kg: 1.25, x: 154, width: 12.6, height: 38, color: "#9aa3af", ink: "#12161c" },
];
const SIDES = [
  PLATES,
  PLATES.map((plate) => ({ ...plate, x: 160 - plate.x - plate.width })), // the left side
];

function Plate({ kg, x, width, height, color, ink }: (typeof PLATES)[number]) {
  const middle = x + width / 2;
  return (
    <G>
      <Rect
        x={x}
        y={60 - height / 2}
        width={width}
        height={height}
        rx={4}
        fill={color}
        stroke={RING}
      />
      <Text
        x={middle}
        y={60}
        fontFamily={FONT.bold}
        fontSize={8.5}
        fill={ink}
        textAnchor="middle"
        alignmentBaseline="central"
        rotation={90}
        origin={[middle, 60]}
      >
        {kg}
      </Text>
    </G>
  );
}

/** The bands in the corner, and the barbell where the picture stands. */
export function WelcomeArt() {
  return (
    <>
      <View style={styles.bands}>
        <Bands height={114} />
      </View>
      <View
        testID="barbell"
        style={styles.room}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.barbell}>
          <Svg width="100%" height="100%" viewBox="-20 0 200 120">
            <Rect x={-20} y={57} width={200} height={6} fill={STEEL} />
            <Rect x={112} y={53} width={60} height={14} rx={2} fill={SLEEVE} />
            <Rect x={46} y={51} width={5} height={18} rx={2} fill={SLEEVE} />
            <Rect x={109} y={51} width={5} height={18} rx={2} fill={SLEEVE} />
            <Rect x={-20} y={53} width={68} height={14} rx={2} fill={SLEEVE} />
            {SIDES.flat().map((plate) => (
              <Plate key={plate.x} {...plate} />
            ))}
          </Svg>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bands: { position: "absolute", top: 0, right: 0 },
  room: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  // The box of 160 is 78% wide. The bar is longer, and Android cuts off what is outside the view.
  barbell: { width: "97.5%", aspectRatio: 200 / 120 },
});
