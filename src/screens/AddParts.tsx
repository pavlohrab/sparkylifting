/** The parts that a pool routine can get, and what each one trains. */
import { type ComponentRef, type RefObject, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { limitsOf } from "../core/allowed";
import {
  fitToLevel,
  type PartInfo,
  PARTS,
  SAME_AS_STEADY,
  type SwimLevel,
  type Trains,
} from "../core/poolParts";
import { affected, loadedBy } from "../core/poolSubstitute";
import type { Place } from "../core/poolPlace";
import type { PoolPart } from "../core/poolTypes";
import type { PoolRoutine } from "../core/routineTypes";
import { isHeld } from "../core/swimNext";
import { placesOf, type Swimmer, swimNow } from "../core/swimNow";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Sheet } from "../ui/Sheet";
import { useTaps } from "./ChangeSheets";
import { PartChoice } from "./PartChoice";
import {
  formOf,
  hasLowHands,
  howOf,
  lengthsSaid,
  noteOf,
  partSaid,
  planOf,
  SPORT_NAME,
} from "./poolWords";

type PoolSport = PoolRoutine["sport"];
type Props = {
  sport: PoolSport;
  parts: PoolPart[];
  place: Place;
  swimmer: Swimmer;
  onAdd: (part: PoolPart) => void;
};

const TRAINS: Record<Trains, string> = {
  stamina: "Endurance",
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
  const { sport, parts, place, swimmer, open, onClose, onAdd } = p;
  /** The open part, and its amounts once one was changed. */
  const [shown, setShown] = useState<PartInfo["id"] | null>(null);
  const [chosen, setChosen] = useState<PoolPart | null>(null);
  /** The newest one. A tap on Add first takes a number that is still typed, before a new draw. */
  const newest = useRef<PoolPart | null>(null);
  const choose = (part: PoolPart | null) => {
    newest.current = part;
    setChosen(part);
  };
  const show = (id: PartInfo["id"] | null) => {
    setShown(id);
    choose(null);
    added.current = false;
  };
  const offers = useMemo(() => swimmer && offersOf(swimmer, place), [swimmer, place]);
  const offer = shown && offers?.get(shown);
  const now = offer ? (chosen ? offer.at(chosen) : offer.usual) : null;
  /** The second of two quick taps adds nothing, and doesn't close the sheet. */
  const added = useRef(false);
  const taps = useTaps();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const close = () => {
    show(null);
    onClose();
  };
  return (
    <Sheet
      title="Add parts"
      open={open}
      onClose={close}
      scroll={scroll}
      footer={
        now ? (
          <Button
            kind="main"
            label={`Add ${lengthsSaid(now.form.part, swimmer!.poolMeters)}`}
            onPress={() => {
              if (added.current) return;
              const part = newest.current ?? now.part;
              show(null);
              added.current = true;
              taps.wait();
              onAdd(part);
            }}
          />
        ) : (
          <Button
            kind="soft"
            label="Done"
            onPress={() => {
              if (!taps.isTooSoon()) close();
            }}
          />
        )
      }
    >
      {swimmer && offers && (
        <Choices
          sport={sport}
          parts={parts}
          place={place}
          swimmer={swimmer}
          offers={offers}
          shown={shown}
          chosen={chosen}
          onShow={show}
          onChange={(next) => choose(next(newest.current ?? offer!.usual.part))}
          scroll={scroll}
        />
      )}
    </Sheet>
  );
}

/** Each part as it would be in the routine, and what is different today. */
function offersOf(swimmer: Swimmer, place: Place) {
  const all = affected(swimmer.body, swimmer.comeback);
  const limits = limitsOf(swimmer.rows);
  const offer = ({ id, usual }: PartInfo, chosen?: PoolPart) => {
    const fitted = fitToLevel(usual, swimmer.level);
    // With an injury, a stage or a break it stays the usual one, never more
    const again = isHeld(fitted, swimmer) ? undefined : swimmer.next?.[id];
    const part = chosen ?? again?.part ?? fitted;
    const form = formOf(part, place, swimmer.poolMeters, swimmer.level);
    const plan = { ...planOf([part], place), noBall: false, easy: false, done: {} };
    const rows = swimNow(plan, swimmer);
    const loads = loadedBy(id, all);
    const note = loads.length
      ? `Not today. It loads ${placesOf(loads)}.`
      : limits.late(usual) || noteOf(rows, 0, form.part);
    const why = chosen ? "" : (again?.why ?? "");
    return { part, form, note, why, how: howOf(rows[0], form.part, form.how) };
  };
  const each = Object.values(PARTS).map(
    (info) => [info.id, (chosen?: PoolPart) => offer(info, chosen)] as const,
  );
  return new Map(each.map(([id, at]) => [id, { usual: at(), at }]));
}

/** What was added of this part last, and how often. Empty when it isn't there. */
function addedText(parts: PoolPart[], id: PartInfo["id"], place: Place, swimmer: Swimmer) {
  const mine = parts.filter(({ part }) => part === id);
  const last = mine.at(-1);
  if (!last) return "";
  const { poolMeters, level } = swimmer;
  const dose = partSaid(formOf(last, place, poolMeters, level).part, poolMeters);
  return mine.length > 1 ? `Added ${mine.length} times, last ${dose}` : `Added ${dose}`;
}

function Choices(
  p: Pick<Props, "sport" | "parts" | "place"> & {
    swimmer: Swimmer;
    offers: ReturnType<typeof offersOf>;
    shown: PartInfo["id"] | null;
    chosen: PoolPart | null;
    onShow: (id: PartInfo["id"] | null) => void;
    onChange: (next: (old: PoolPart) => PoolPart) => void;
    scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
  },
) {
  const { sport, parts, place, swimmer, offers, shown, chosen } = p;
  const { colors } = useTheme();
  const [trains, setTrains] = useState<Trains | null>(null);
  const reduced = useReducedMotion();
  const lowHands = hasLowHands(swimmer);
  /** How far down each sport, group and row is in the one around it. */
  const tops = useRef(new Map<string, number>());
  const note = (key: string) => (e: LayoutChangeEvent) => {
    tops.current.set(key, e.nativeEvent.layout.y);
  };
  /** The row that was just opened and is not yet in view. */
  const wanted = useRef<PartInfo["id"] | null>(null);
  const bring = (keys: string[]) => {
    // After the layout of what is around the row
    requestAnimationFrame(() => {
      const y = keys.reduce((sum, key) => sum + (tops.current.get(key) ?? 0), 0);
      p.scroll.current?.scrollTo({ y, animated: !reduced });
    });
  };
  return (
    <>
      <View style={styles.chips}>
        {FILTERS.map((each) => (
          <Chip
            key={each}
            label={TRAINS[each]}
            on={each === trains}
            onPress={() => {
              // An open part that is filtered away could be added unseen
              p.onShow(null);
              setTrains(each === trains ? null : each);
            }}
          />
        ))}
      </View>
      {groupsOf(sport, trains, swimmer.level).map(({ from, groups }) => (
        <View key={from} testID={`from-${from}`} onLayout={note(from)}>
          {from !== sport && groups.length > 0 && (
            <Text accessibilityRole="header" style={[styles.from, { color: colors.ink }]}>
              From {SPORT_NAME[from].toLowerCase()}
            </Text>
          )}
          {groups.map((group) => {
            const groupKey = `${from}-${group.name}`;
            return (
              <View key={group.name} testID={`group-${groupKey}`} onLayout={note(groupKey)}>
                <Text accessibilityRole="header" style={[styles.group, { color: colors.ink2 }]}>
                  {group.name}
                </Text>
                {group.parts.map((info) => (
                  <PartChoice
                    key={info.id}
                    info={info}
                    offer={
                      shown === info.id && chosen
                        ? offers.get(info.id)!.at(chosen)
                        : offers.get(info.id)!.usual
                    }
                    lowHands={lowHands}
                    place={place}
                    poolMeters={swimmer.poolMeters}
                    level={swimmer.level}
                    added={addedText(parts, info.id, place, swimmer)}
                    open={shown === info.id}
                    onToggle={() => {
                      wanted.current = shown === info.id ? null : info.id;
                      p.onShow(wanted.current);
                    }}
                    onChange={p.onChange}
                    onLayout={(e) => {
                      note(info.id)(e);
                      if (wanted.current !== info.id) return;
                      wanted.current = null;
                      bring([from, groupKey, info.id]);
                    }}
                  />
                ))}
              </View>
            );
          })}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  from: { marginTop: 28, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  group: { marginTop: 18, fontFamily: FONT.semibold, fontSize: SIZE.small },
});
