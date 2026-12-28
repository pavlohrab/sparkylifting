/** "Where?" after "It hurts", the same for every sport. */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { InjuryArea } from "../core/body";
import { Chip } from "../ui/Chip";
import { Sheet } from "../ui/Sheet";
import { PLACES } from "./places";

export function WhereSheet<More extends string = never>(p: {
  open: boolean;
  onClose: () => void;
  onPlace: (area: InjuryArea | More) => void;
  /** Places after the usual ones. */
  more?: [string, More][];
  chosen?: string | null;
  /** More chips, then what stands under the chips. */
  chips?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Sheet title="Where?" open={p.open} onClose={p.onClose}>
      <View style={styles.sheet}>
        <View style={styles.places}>
          {[...PLACES, ...(p.more ?? [])].map(([name, area]) => (
            <Chip key={area} label={name} on={p.chosen === area} onPress={() => p.onPlace(area)} />
          ))}
          {p.chips}
        </View>
        {p.children}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 10 },
  places: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingVertical: 4 },
});
