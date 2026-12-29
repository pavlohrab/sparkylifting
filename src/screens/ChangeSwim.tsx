/** The parts of a finished swim, corrected in the same table as in the running one. */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type SavedPart, savedParts } from "../core/pastSwims";
import { partText } from "../core/poolParts";
import type { PoolPart, PoolPartId } from "../core/poolTypes";
import { isLastTime } from "../core/swimSpeed";
import type { ShownRow } from "../core/rowTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import type { PartCard } from "./partColumns";
import { PartTable } from "./PartTable";
import { usePartPad } from "./usePartPad";

const MOST_ROWS = 99;

/**
 * What was changed is kept here until Save. `parts` is null while nothing is changed. `pad` takes
 * the place of the buttons under the sheet.
 */
export function useSwimEdit(workout: WorkoutRecord) {
  const { swims } = useServices();
  const first = savedParts(workout.exercises);
  const [edits, setEdits] = useState<SavedPart[] | null>(null);
  const parts = edits ?? first;
  const [read, setRead] = useState<{
    poolMeters: number;
    last: Partial<Record<PoolPartId, PoolPart[]>>;
  } | null>(null);
  const { finishedAt, sport } = workout;
  useEffect(() => {
    if (sport === "lift") return;
    Promise.all([swims.settings(), swims.lastRows(finishedAt)]).then(
      ([{ poolMeters }, last]) => setRead({ poolMeters, last }),
      (error: unknown) => addLog(`[Lifting] Could not read the swims before: ${error}`, "ERROR"),
    );
  }, [swims, finishedAt, sport]);
  const poolMeters = workout.poolMeters ?? read?.poolMeters ?? 25;

  const change = (index: number, next: (part: SavedPart) => SavedPart) =>
    setEdits((old) => (old ?? first).map((part, i) => (i === index ? next(part) : part)));
  const changeRows = (index: number, next: (rows: ShownRow[]) => ShownRow[]) =>
    change(index, (part) => ({ ...part, rows: next(part.rows) }));
  const tick = (index: number, at: number) =>
    changeRows(index, (rows) =>
      rows.map((row) => (row.at === at ? { ...row, done: !row.done } : row)),
    );

  const names = parts.map(({ rows }) => partText(rows[0]!.part).name);
  const isLast = (index: number, { rows }: SavedPart) =>
    isLastTime({ now: rows[0]!.part, ofAll: !!first[index]!.seconds });
  const cards = parts.map((part, i): PartCard => {
    const { rows, seconds, last } = part;
    const time = isLast(i, part) ? last : seconds;
    // A name can be there twice, such as two freestyles
    const before = names.slice(0, i).filter((name) => name === names[i]).length;
    return {
      name: before ? `${names[i]} ${before + 1}` : names[i]!,
      ...{ now: rows[0]!.part, rows, canAddRow: rows.length < MOST_ROWS },
      ...(time && { time }),
      ofAll: !!first[i]!.seconds,
    };
  });
  const pad = usePartPad({
    ...{ cards, poolMeters, isSaved: true },
    onValue: (index, at, key, value, also) =>
      changeRows(index, (rows) =>
        rows.map((row) => {
          if (row.at !== at && !also.includes(row.at)) return row;
          const own = row.at === at ? [...new Set([...row.own, key])] : row.own;
          return { ...row, own, part: { ...row.part, [key]: value } };
        }),
      ),
    onTime: (index, seconds) =>
      change(index, (part) => ({ ...part, [isLast(index, part) ? "last" : "seconds"]: seconds })),
    onDone: tick,
  });
  const add = (index: number) =>
    changeRows(index, (rows) => {
      const last = rows.at(-1)!;
      const at = Math.max(first[index]!.rows.length - 1, ...rows.map((row) => row.at)) + 1;
      // It is added because it was swum
      return [...rows, { ...last, at, done: true, own: [] }];
    });
  const remove = (index: number, at: number) =>
    changeRows(index, (rows) => (rows.length > 1 ? rows.filter((row) => row.at !== at) : rows));

  const isChanged = !!edits && JSON.stringify(edits) !== JSON.stringify(first);
  return {
    ...{ cards, poolMeters, pad, tick, add, remove, last: read?.last ?? {} },
    parts: isChanged ? parts : null,
    reset: () => {
      pad.hide();
      setEdits(null);
    },
  };
}

export type SwimEdit = ReturnType<typeof useSwimEdit>;

export function ChangeSwim({ edit }: { edit: SwimEdit }) {
  const { colors } = useTheme();
  const { cards, pad, last, poolMeters, tick, add, remove } = edit;
  const { content } = pad;
  const [chosen, setChosen] = useState<{ part: number; at: number } | null>(null);
  const card = chosen && cards[chosen.part];
  const number = card ? card.rows.findIndex((row) => row.at === chosen.at) + 1 : 0;
  return (
    <View ref={content} collapsable={false}>
      <Text style={[styles.text, { color: colors.ink2 }]}>
        A set without a tick counts as not done.
      </Text>
      {cards.map((one, index) => (
        <View key={index} style={styles.part}>
          <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
            {one.name}
          </Text>
          <PartTable
            card={one}
            index={index}
            poolMeters={poolMeters}
            last={last[one.now!.part] ?? []}
            pad={pad}
            onTick={(row) => tick(index, row.at)}
            onAdd={() => add(index)}
            onRemove={(row) => {
              pad.hide();
              setChosen({ part: index, at: row.at });
            }}
          />
        </View>
      ))}
      <Sheet
        title={card ? `Set ${number} of ${card.name}` : ""}
        open={!!card}
        onClose={() => setChosen(null)}
      >
        <Button
          kind="danger"
          label="Remove set"
          onPress={() => {
            if (chosen) remove(chosen.part, chosen.at);
            setChosen(null);
          }}
        />
      </Sheet>
    </View>
  );
}

/** The number pad under a sheet, as wide as the sheet. */
export function PadFoot({ edit }: { edit: SwimEdit }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.pad, { marginBottom: -insets.bottom - 18 }]}>{edit.pad.pad}</View>;
}

const styles = StyleSheet.create({
  part: { gap: 4 },
  head: { marginTop: 16, fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
  pad: { marginHorizontal: -SIZE.gutter, marginTop: -12 },
});
