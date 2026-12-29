/** The open part of the running swim: the table of lifting, the time of all its sets, and rest. */
import { StyleSheet, Text, View } from "react-native";
import { intensityOf } from "../core/poolParts";
import type { ShownRow } from "../core/poolRows";
import type { PoolPart } from "../core/poolTypes";
import type { SwimCard } from "../core/swimCards";
import { isLastTime, targetText } from "../core/swimSpeed";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Cell, COLUMNS, SetRow } from "../ui/SetRow";
import { Table } from "../ui/SetTable";
import { columnOf, previousSaid, saidIn, valueIn } from "./partColumns";
import type { PartPad } from "./usePartPad";
import { clock, timeSaid } from "./words";

/** A medley has each stroke for its own length, so only its sets can change. */
const isMedley = (part: string) => part === "strokes" || part.startsWith("med");

export function PartTable(p: {
  card: SwimCard;
  index: number;
  poolMeters: number;
  /** Its done rows in the last workout that had it. */
  last: PoolPart[];
  pad: PartPad;
  onTick: (row: ShownRow) => void;
  onAdd: () => void;
  onRemove: (row: ShownRow) => void;
}) {
  const { colors } = useTheme();
  const { card, index, pad } = p;
  const { rows, time } = card;
  const column = columnOf(rows, p.poolMeters);
  const here = pad.cursor?.part === index ? pad.cursor : null;
  const next = rows.find((row) => !row.done);
  // A speed part asks for the time of its last repeat, in place of the time of all of them
  const isLast = isLastTime(card);
  const name = isLast ? "Last one" : "Time";
  const target = card.now ? targetText(card.now) : "";
  const fixed = column.key === "meters" && !!card.now && isMedley(card.now.part);
  return (
    <View style={styles.wrap}>
      <Table heads={[column.head, "%"]}>
        {rows.map((row, i) => {
          const value = valueIn(row, column);
          const percent = intensityOf(row.part);
          return (
            <SetRow
              key={row.at}
              testID={`row ${index} ${i}`}
              exercise={card.name}
              number={`${i + 1}`}
              previous={previousSaid(p.last[i] ?? p.last.at(-1), column)}
              cells={[
                {
                  field: "amount",
                  value: column.head === "Time" ? clock(value) : `${value}`,
                  said: saidIn(value, column),
                  ...(column.head === "Lengths" && { under: `${row.part.meters} m` }),
                },
                { field: "intensity", value: `${percent}`, said: `${percent} percent` },
              ]}
              done={row.done}
              next={row === next}
              onTick={() => p.onTick(row)}
              onNumber={rows.length > 1 ? () => p.onRemove(row) : undefined}
              open={here?.at === row.at ? here : null}
              onCell={(field) => {
                if (!fixed || field !== "amount") pad.open(index, row.at, field);
              }}
              rowRef={pad.row}
            />
          );
        })}
      </Table>
      {card.canAddRow && <Button kind="soft" icon="plus" label="Add set" onPress={p.onAdd} />}
      {target !== "" && <Text style={[styles.hint, { color: colors.ink }]}>{target}</Text>}
      {isLast && !time && (
        <Text style={[styles.hint, { color: colors.ink2 }]}>
          Start when the clock on the wall shows a full minute, and look at it again when you touch
          the wall.
        </Text>
      )}
      <View ref={here?.at === null ? pad.row : undefined} collapsable={false} style={styles.time}>
        <Text style={[styles.label, { color: colors.ink }]}>{name}</Text>
        <View style={styles.field}>
          <Cell
            value={time ? (isLast ? `${time} s` : clock(time)) : ""}
            hint={time ? undefined : "Add"}
            said={time ? (isLast ? `${time} seconds` : timeSaid(time)) : "not set"}
            where={`${card.name}, ${name.toLowerCase()}`}
            done={false}
            open={here?.at === null ? here : null}
            onPress={() => pad.openTime(index)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  time: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12 },
  label: { fontFamily: FONT.bold, fontSize: SIZE.text },
  hint: { fontFamily: FONT.medium, fontSize: SIZE.small },
  field: { width: 96, marginRight: COLUMNS.tick.width - SIZE.gutter },
});
