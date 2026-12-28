import { StyleSheet, View } from "react-native";
import { Svg } from "react-native-svg";
import { Bands } from "./Bands";
import { BARBELL, BarSteel, Plate } from "./Gear";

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
            <BarSteel />
            {BARBELL.flat().map((plate) => (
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
