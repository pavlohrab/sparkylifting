/** The parts that a pool routine can get, and what each one trains. */
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import { limitsOf } from "../core/allowed";
import {
  fitToLevel,
  intensityOf,
  type PartInfo,
  PARTS,
  SAME_AS_STEADY,
  type SwimLevel,
  type Trains,
} from "../core/poolParts";
import { affected, loadedBy } from "../core/poolSubstitute";
import type { Place } from "../core/poolPlace";
import type { PoolPart, Intensity } from "../core/poolTypes";
import type { PoolRoutine } from "../core/routineTypes";
import { doseText } from "../core/swim";
import { placesOf, type Swimmer, swimNow } from "../core/swimNow";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { IntensityRow } from "../ui/IntensityRow";
import { Chip } from "../ui/Chip";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { Figure } from "./PoolPartRow";
import { formOf, hasLowHands, howOf, noteOf, planOf, SPORT_NAME } from "./poolWords";

type PoolSport = PoolRoutine["sport"];
type Props = {
  sport: PoolSport;
  parts: PoolPart[];
  place: Place;
  swimmer: Swimmer;
  onAdd: (part: PoolPart) => void;
};

const TRAINS: Record<Trains, string> = {
  stamina: "Stamina",
  power: "Speed and power",
  stay: "Staying up",
  technique: "Technique",
};
const FILTERS = Object.keys(TRAINS) as Trains[];

/** The groups of this sport first. */
function groupsOf(sport: PoolSport, trains: Trains | null, level: SwimLevel) {
  const other: PoolSport = sport === "swim" ? "polo" : "swim";
  return [sport, other].map((from) => {
    const inside = Object.values(PARTS).filter(
      (part) =>
        part.sport === from &&
        !SAME_AS_STEADY.includes(part.id) &&
        (!trains || part.trains === trains) &&
        // At a low level a long medley is the short one, which is there already
        fitToLevel(part.usual, level).part === part.id,
    );
    const names = [...new Set(inside.map(({ group }) => group))];
    return {
      from,
      groups: names.map((name) => ({
        name,
        parts: inside.filter(({ group }) => group === name),
      })),
    };
  });
}

export function AddParts(
  p: Omit<Props, "swimmer"> & {
    swimmer: Swimmer | null;
    open: boolean;
    onClose: () => void;
  },
) {
  const { open, onClose, swimmer, ...others } = p;
  return (
    <Sheet
      title="Add parts"
      open={open}
      onClose={onClose}
      footer={<Button kind="main" label="Done" onPress={onClose} />}
    >
      {swimmer && <Choices {...others} swimmer={swimmer} />}
    </Sheet>
  );
}

function Choices({ sport, parts, place, swimmer, onAdd }: Props) {
  const { colors } = useTheme();
  const [trains, setTrains] = useState<Trains | null>(null);
  const [shown, setShown] = useState<PartInfo["id"] | null>(null);
  /** Each part as it would be in the routine, and what is different today. */
  const offers = useMemo(() => {
    const all = affected(swimmer.body, swimmer.comeback);
    const limits = limitsOf(swimmer.rows);
    const offer = ({ id, usual }: PartInfo, intensity?: Intensity) => {
      const part = { ...fitToLevel(usual, swimmer.level), ...(intensity && { intensity }) };
      const form = formOf(part, place, swimmer.poolMeters, swimmer.level);
      const plan = { ...planOf([part], place), noBall: false, easy: false, done: {} };
      const rows = swimNow(plan, swimmer);
      const loads = loadedBy(id, all);
      const note = loads.length
        ? `Not today. It loads ${placesOf(loads)}.`
        : limits.late(usual) || noteOf(rows, 0, form.part);
      return { part, form, note, how: howOf(rows[0], form.part, form.how) };
    };
    const each = Object.values(PARTS).map(
      (info) => [info.id, (intensity?: Intensity) => offer(info, intensity)] as const,
    );
    return new Map(each.map(([id, at]) => [id, { usual: at(), at }]));
  }, [swimmer, place]);
  const lowHands = hasLowHands(swimmer);
  return (
    <>
      <View style={styles.chips}>
        {FILTERS.map((each) => (
          <Chip
            key={each}
            label={TRAINS[each]}
            on={each === trains}
            onPress={() => setTrains(each === trains ? null : each)}
          />
        ))}
      </View>
      {groupsOf(sport, trains, swimmer.level).map(({ from, groups }) => (
        <View key={from}>
          {from !== sport && groups.length > 0 && (
            <Text accessibilityRole="header" style={[styles.from, { color: colors.ink }]}>
              From {SPORT_NAME[from].toLowerCase()}
            </Text>
          )}
          {groups.map((group) => (
            <View key={group.name}>
              <Text accessibilityRole="header" style={[styles.group, { color: colors.ink2 }]}>
                {group.name}
              </Text>
              {group.parts.map((info) => (
                <Choice
                  key={info.id}
                  info={info}
                  offers={offers.get(info.id)!}
                  lowHands={lowHands}
                  alone={place === "alone"}
                  count={parts.filter(({ part }) => part === info.id).length}
                  open={shown === info.id}
                  onToggle={() => setShown(shown === info.id ? null : info.id)}
                  onAdd={onAdd}
                />
              ))}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

/** `part`: what a tap adds. `form`: as the pool has it. */
type Offer = { part: PoolPart; form: ReturnType<typeof formOf>; note: string; how: string };

function Choice(p: {
  info: PartInfo;
  /** `usual`: at the level of the person. `at`: with a chosen intensity. */
  offers: { usual: Offer; at: (intensity: Intensity) => Offer };
  lowHands: boolean;
  alone: boolean;
  /** How often it is in the routine. */
  count: number;
  open: boolean;
  onToggle: () => void;
  onAdd: (part: PoolPart) => void;
}) {
  const { colors } = useTheme();
  const { info, count, open, lowHands, alone } = p;
  const [intensity, setIntensity] = useState<Intensity | null>(null);
  const { part, form, note, how } = intensity ? p.offers.at(intensity) : p.offers.usual;
  const { name } = form;
  const muscles = info.main.map((muscle) => MUSCLE_NAME[muscle]).join(", ");
  const about = `${doseText(form.part)}. ${muscles}`;
  return (
    <View testID={`add-${info.id}`} style={[styles.row, { borderColor: colors.line }]}>
      <View style={styles.head}>
        <Press
          label={[name, about, note].filter(Boolean).join(", ")}
          state={{ expanded: open }}
          onPress={p.onToggle}
          scale={0.98}
          style={styles.toggle}
        >
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{about}</Text>
          {count > 0 && (
            <Text style={[styles.sub, { color: colors.ink }]}>
              {count > 1 ? `Added ${count} times` : "Added"}
            </Text>
          )}
          {note !== "" && <Text style={[styles.sub, { color: colors.ink }]}>{note}</Text>}
        </Press>
        <Press
          label={`Add ${name}`}
          onPress={() => p.onAdd(part)}
          style={{ ...styles.add, backgroundColor: colors.soft }}
        >
          <Text style={[styles.addText, { color: colors.ink }]}>{count ? "Add again" : "Add"}</Text>
        </Press>
      </View>
      {open && (
        <View style={styles.open}>
          <Figure part={part.part} moving large lowHands={lowHands} alone={alone} />
          <Text style={[styles.how, { color: colors.ink }]}>{how}</Text>
          <IntensityRow value={intensityOf(part)} onChange={setIntensity} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  from: { marginTop: 28, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  group: { marginTop: 18, fontFamily: FONT.semibold, fontSize: SIZE.small },
  row: { borderBottomWidth: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  toggle: { flex: 1, minHeight: 72, justifyContent: "center", paddingVertical: 9 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  add: {
    minWidth: 60,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: SIZE.buttonRadius,
  },
  addText: { fontFamily: FONT.bold, fontSize: 15 },
  open: { gap: 8, paddingBottom: 14 },
  how: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
