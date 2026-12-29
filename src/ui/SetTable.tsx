import type { ComponentRef, ReactNode, RefObject } from "react";
import { type StyleProp, StyleSheet, Text, type TextStyle, View } from "react-native";
import type { LiveExercise, LiveSet } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import type { LoggedSet } from "../core/targetTypes";
import { isSaidEach } from "../core/volume";
import { COLUMNS, type Field, type RowCell, SetRow } from "./SetRow";

/** The field that the number pad types into. */
export type Typing = {
  /** `text` is what is typed so far, or `null` before the first key. */
  cell: { setId: string; field: Field; text: string | null } | null;
  onCell: (set: LiveSet, field: Field) => void;
  /** For the row of that field. */
  rowRef: RefObject<ComponentRef<typeof View> | null>;
};

type Props = {
  /** By the number of the working set: do as many reps as you can. */
  orMore?: boolean[] | undefined;
  /** The ids of the sets whose weight is still a guess. */
  guessed?: string[] | undefined;
  exercise: LiveExercise;
  /** The first open set of the workout. */
  nextId: string | undefined;
  onTick: (set: LiveSet) => void;
  onSet: (set: LiveSet) => void;
  typing: Typing;
};

export function SetTable(props: Props) {
  const { exercise, nextId, onTick, onSet, typing, orMore, guessed } = props;
  const { timed, sets, name } = exercise;
  const { cell } = typing;
  // An erased weight keeps its column while it is typed
  const weighted = exercise.stepKg > 0 || sets.some(({ id, kg }) => kg > 0 || id === cell?.setId);
  const last = exercise.last.filter(({ warmup }) => !warmup);
  const working = sets.filter(({ warmup }) => !warmup);
  // Of two dumbbells the weight is that of one
  const kgSaid = isSaidEach(exercise.key) ? "kg each" : "kg";
  return (
    <Table heads={[...(weighted ? [kgSaid] : []), timed ? "Sec" : "Reps"]}>
      {sets.map((set) => {
        const place = working.indexOf(set);
        const amount = timed ? set.seconds : set.reps;
        const unit = `${timed ? "second" : "rep"}${amount === 1 ? "" : "s"}`;
        // What was done is a number of its own
        const more = !set.warmup && !!orMore?.[place] && !set.completedAt && amount !== null;
        const guess = !!guessed?.includes(set.id);
        const weight: RowCell = {
          field: "kg",
          // A weight of 0 isn't known, so its field is empty
          value: `${set.kg || ""}`,
          said: set.kg ? `${set.kg} ${kgSaid}${guess ? ", a guess" : ""}` : "Weight not set",
          guess,
          hint: set.kg ? undefined : "kg",
        };
        return (
          <SetRow
            key={set.id}
            testID={`set ${set.id}`}
            exercise={name}
            number={set.warmup ? "W" : `${place + 1}`}
            previous={lastSaid(set.warmup ? null : (last[place] ?? null), timed, weighted)}
            cells={[
              ...(weighted ? [weight] : []),
              {
                field: "amount",
                value: `${amount ?? ""}${more ? "+" : ""}`,
                said: `${amount ?? "no"} ${more ? "or more " : ""}${unit}`,
              },
            ]}
            done={set.completedAt !== null}
            next={set.id === nextId}
            onTick={() => onTick(set)}
            onNumber={sets.length > 1 ? () => onSet(set) : undefined}
            open={cell?.setId === set.id ? cell : null}
            onCell={(field) => typing.onCell(set, field)}
            rowRef={typing.rowRef}
          />
        );
      })}
    </Table>
  );
}

function lastSaid(last: LoggedSet | null, timed: boolean, weighted: boolean): string {
  if (!last) return "None";
  const amount = (timed ? last.seconds : last.reps) ?? 0;
  return weighted && last.kg ? `${last.kg} × ${amount}` : `${amount}`;
}

/** The head of the columns and the rows under it. `heads` are those of the numbers. */
export function Table(p: { heads: string[]; children: ReactNode }) {
  const { colors } = useTheme();
  const head = [styles.head, { color: colors.ink2 }];
  return (
    <View style={styles.table}>
      <View style={styles.row}>
        <Head style={[head, COLUMNS.number, styles.center]}>Set</Head>
        <Head style={[head, COLUMNS.last, styles.apart]}>Previous</Head>
        {p.heads.map((each) => (
          <Head key={each} style={[head, COLUMNS.field, styles.center]}>
            {each}
          </Head>
        ))}
        <View style={styles.check}>
          <Icon name="check" size={18} color={colors.ink2} />
        </View>
      </View>
      {p.children}
    </View>
  );
}

/** One word, which gets smaller instead of being cut when large text has no room for it. */
function Head(p: { style: StyleProp<TextStyle>; children: string }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit style={p.style}>
      {p.children}
    </Text>
  );
}

const styles = StyleSheet.create({
  // To the edges of the screen, so that a done row is green all the way
  table: { marginHorizontal: -SIZE.gutter },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  head: { fontFamily: FONT.semibold, fontSize: 13 },
  center: { textAlign: "center" },
  // With large text "Previous" and "kg each" would read as one
  apart: { paddingHorizontal: 6 },
  check: { width: COLUMNS.tick.width, alignItems: "center" },
});
