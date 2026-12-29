/** Changes one open part of the running swim, or takes it out. */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { intensityOf, type SwimLevel } from "../core/poolParts";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import { Button } from "../ui/Button";
import { IntensityRow } from "../ui/IntensityRow";
import { Cells } from "./BuilderEdit";
import { PartSteppers } from "./PartSteppers";

export function SwimPartChange(p: {
  part: PoolPart;
  place: Place;
  poolMeters: number;
  level: SwimLevel;
  onChange: (next: (part: PoolPart) => PoolPart) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <Button kind="quiet" label={open ? "Close" : "Change"} onPress={() => setOpen(!open)} />
      {open && (
        <>
          <Cells>
            <PartSteppers
              part={p.part}
              place={p.place}
              poolMeters={p.poolMeters}
              level={p.level}
              onChange={p.onChange}
            />
          </Cells>
          <IntensityRow
            value={intensityOf(p.part)}
            onChange={(intensity) => p.onChange((part) => ({ ...part, intensity }))}
          />
          <Button kind="danger" label="Remove" onPress={p.onRemove} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: 8 } });
