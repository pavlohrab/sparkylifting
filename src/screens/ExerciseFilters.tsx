import { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MUSCLE_NAME, REGIONS } from "../catalog/labels";
import type { Filters } from "../core/search";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { chosen, NO_FILTERS, SECTIONS, toggleMuscle } from "./filterOptions";

type Change = (filters: Filters) => void;
type SheetProps = {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: Change;
  /** How many exercises the filters leave. */
  count: number;
  /** The filters that `count` belongs to. It comes a moment after a tap. */
  shown: Filters;
};

export function MuscleSheet({ open, onClose, filters, onChange, count, shown }: SheetProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [out, setOut] = useState(false);
  // Next to the chips a large name of a region would leave them no room.
  const region = fontScale > 1.2 ? styles.regionAbove : styles.region;
  const { muscles, without, includeHelping } = filters;
  const close = () => {
    setOut(false);
    onClose();
  };
  return (
    <Sheet
      title="Muscle"
      open={open}
      onClose={close}
      footer={
        <Footer filters={filters} onChange={onChange} count={count} shown={shown} onClose={close} />
      }
    >
      <View style={[styles.tabs, { backgroundColor: colors.soft }]}>
        {[false, true].map((it) => {
          const label = it ? "Leaves it out" : "Works this muscle";
          return (
            <Press
              key={label}
              label={label}
              state={{ selected: it === out }}
              onPress={() => setOut(it)}
              style={{ ...styles.tab, ...(it === out && { backgroundColor: colors.bg }) }}
            >
              <Text style={[styles.tabName, { color: it === out ? colors.ink : colors.ink2 }]}>
                {label}
              </Text>
            </Press>
          );
        })}
      </View>
      {REGIONS.map(({ name, muscles: all }) => (
        <View key={name} style={region}>
          <Text accessibilityRole="header" style={[styles.regionName, { color: colors.ink2 }]}>
            {name}
          </Text>
          <View style={[styles.chips, fontScale > 1.2 ? null : styles.fill]}>
            {all.map((muscle) => {
              const no = without.includes(muscle);
              return (
                <Chip
                  key={muscle}
                  label={no ? `No ${MUSCLE_NAME[muscle]}` : MUSCLE_NAME[muscle]}
                  on={no || muscles.includes(muscle)}
                  out={no}
                  onPress={() => onChange(toggleMuscle(filters, muscle, out))}
                />
              );
            })}
          </View>
        </View>
      ))}
      <Press
        role="switch"
        label={HELPING}
        state={{ checked: includeHelping, disabled: !muscles.length }}
        disabled={!muscles.length}
        onPress={() => onChange({ ...filters, includeHelping: !includeHelping })}
        scale={0.98}
        style={{ ...styles.helping, opacity: muscles.length ? 1 : 0.45 }}
      >
        <Text style={[styles.helpingText, { color: colors.ink }]}>{HELPING}</Text>
        <View
          style={[styles.track, { backgroundColor: includeHelping ? colors.action : colors.soft2 }]}
        >
          <View
            style={[styles.knob, { backgroundColor: colors.bg }, includeHelping && styles.knobOn]}
          />
        </View>
      </Press>
    </Sheet>
  );
}

const HELPING = "Include exercises where it helps";

export function FilterSheet({ open, onClose, filters, onChange, count, shown }: SheetProps) {
  const { colors } = useTheme();
  return (
    <Sheet
      title="Filters"
      open={open}
      onClose={onClose}
      footer={
        <Footer
          filters={filters}
          onChange={onChange}
          count={count}
          shown={shown}
          onClose={onClose}
        />
      }
    >
      {SECTIONS.map(({ title, options }) => (
        <View key={title} style={styles.section}>
          <Text accessibilityRole="header" style={[styles.sectionName, { color: colors.ink }]}>
            {title}
          </Text>
          <View style={styles.chips}>
            {options.map(({ label, on, toggle }) => (
              <Chip
                key={label}
                label={label}
                on={on(filters)}
                onPress={() => onChange(toggle(filters))}
              />
            ))}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

function Footer({ filters, onChange, count, shown, onClose }: Omit<SheetProps, "open">) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.footer}>
      <Button
        kind="soft"
        label="Clear"
        disabled={!chosen(shown).length}
        onPress={() => onChange({ ...NO_FILTERS, q: filters.q })}
      />
      <View style={[styles.show, { flexBasis: 180 * fontScale }]}>
        <Button
          kind="main"
          label={count ? `Show ${counted(count)}` : "Nothing found"}
          disabled={!count}
          onPress={onClose}
        />
      </View>
    </View>
  );
}

export const counted = (count: number): string =>
  `${count} ${count === 1 ? "exercise" : "exercises"}`;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabs: { flexDirection: "row", marginTop: 6, marginBottom: 10, padding: 4, borderRadius: 26 },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: SIZE.touch,
    paddingHorizontal: 6,
    borderRadius: 22,
  },
  tabName: { fontFamily: FONT.semibold, fontSize: 15, textAlign: "center" },
  region: { flexDirection: "row", gap: 8, paddingVertical: 6 },
  regionAbove: { gap: 6, paddingVertical: 6 },
  regionName: { minWidth: 76, paddingTop: 12, fontFamily: FONT.medium, fontSize: SIZE.small },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  helping: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    marginTop: 6,
  },
  helpingText: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  track: { width: 50, height: 30, padding: 3, borderRadius: 15 },
  knob: { width: 24, height: 24, borderRadius: 12 },
  knobOn: { alignSelf: "flex-end" },
  section: { gap: 8, marginTop: 18 },
  sectionName: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  footer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  show: { flexGrow: 1, flexShrink: 1 },
});
