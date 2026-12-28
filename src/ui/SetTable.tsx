import type { ComponentRef, RefObject } from "react";
import { type StyleProp, StyleSheet, Text, type TextStyle, View } from "react-native";
import { isWeightMissing } from "../core/painCap";
import type { LiveExercise, LiveSet } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { COLUMNS, type Field, SetRow } from "./SetRow";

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
  exercise: LiveExercise;
  /** The first open set of the workout. */
  nextId: string | undefined;
  onTick: (set: LiveSet) => void;
  typing: Typing;
};

export function SetTable({ exercise, nextId, onTick, typing, orMore }: Props) {
  const { colors } = useTheme();
  const { timed, sets, name } = exercise;
  const { cell } = typing;
  // An erased weight keeps its column while it is typed
  const weighted = exercise.stepKg > 0 || sets.some(({ id, kg }) => kg > 0 || id === cell?.setId);
  const last = exercise.last.filter(({ warmup }) => !warmup);
  const working = sets.filter(({ warmup }) => !warmup);
  const head = [styles.head, { color: colors.ink2 }];
  return (
    <View style={styles.table}>
      <View style={styles.row}>
        <Head style={[head, COLUMNS.number, styles.center]}>Set</Head>
        <Head style={[head, COLUMNS.last]}>Previous</Head>
        {weighted && <Head style={[head, COLUMNS.field, styles.center]}>kg</Head>}
        <Head style={[head, COLUMNS.field, styles.center]}>{timed ? "Sec" : "Reps"}</Head>
        <View style={styles.check}>
          <Icon name="check" size={18} color={colors.ink2} />
        </View>
      </View>
      {sets.map((set) => {
        const place = working.indexOf(set);
        return (
          <SetRow
            key={set.id}
            exercise={name}
            orMore={!set.warmup && !!orMore?.[place]}
            number={set.warmup ? "W" : `${place + 1}`}
            set={set}
            last={set.warmup ? null : (last[place] ?? null)}
            timed={timed}
            weighted={weighted}
            noWeight={isWeightMissing(set, { ...exercise, catalogId: exercise.key })}
            next={set.id === nextId}
            onTick={() => onTick(set)}
            open={cell?.setId === set.id ? cell : null}
            onCell={(field) => typing.onCell(set, field)}
            rowRef={typing.rowRef}
          />
        );
      })}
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
  check: { width: COLUMNS.tick.width, alignItems: "center" },
});
