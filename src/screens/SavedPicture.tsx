/**
 * The picture of a saved workout, as it is on the screen and as it is shared. It is one drawing, so
 * the shared one has nothing that the screen doesn't show.
 */
import type { Ref } from "react";
import { StyleSheet, View } from "react-native";
import { G, Path, Rect, Svg, Text } from "react-native-svg";
import { PARTS } from "../core/poolParts";
import type { SavedSummary, Worked } from "../core/saved";
import { FONT, useTheme } from "../theme";
import { Figure, sentence } from "../ui/BodyMap";

export const PICTURE = { width: 1080, height: 1350 };

/** The rows end above the plates. A row with a value has it on a second line. */
const LIFTS = { most: 5, step: 88 };
const SWIMS = { most: 7, step: 60 };
const FIRST = 556;
/** The text in a drawing can't break or shrink by itself. */
const cut = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

const BANDS = ["#3f9fd1", "#0b7a4b", "#93bf2f", "#fbd13d", "#f39a2e"];
/** Color and height. They have no number, which would read as a weight. */
const PLATES = [
  ["#d5281c", 250],
  ["#1257c9", 250],
  ["#f2c51d", 210],
  ["#1b8a4d", 176],
  ["#eceff3", 138],
  ["#d5281c", 250],
  ["#1257c9", 250],
] as const;

/** What the drawing says, for a screen reader. */
/** Two parts of the pool can have one name. */
const namesOf = (parts: SavedSummary["parts"]) => [...new Set(parts.map((id) => PARTS[id].name))];

const unitOf = ({ unit, isAbout }: SavedSummary["big"]) => (isAbout ? `${unit}, estimated` : unit);

export function said({ name, date, big, facts, parts }: SavedSummary, muscles: Worked): string {
  return [
    `${name}, ${date}`,
    `${big.value.toLocaleString("en")} ${unitOf(big)}`,
    ...facts.map(({ label, value }) => `${label} ${value}`),
    ...namesOf(parts),
    ...(Object.keys(muscles).length ? [sentence({ left: muscles, right: muscles })] : []),
  ].join(", ");
}

export function SavedPicture(p: { summary: SavedSummary; muscles: Worked; svg: Ref<Svg> }) {
  const { summary, muscles, svg } = p;
  const { colors } = useTheme();
  const { sport, name, date, big, facts, parts } = summary;
  // The time, and the sets when the big number isn't about them, go next to the date
  const inHead = big.unit === "kg lifted" ? 2 : 1;
  const head = facts
    .slice(0, inHead)
    .map(({ label, value }) =>
      label === "Sets" ? `${value} ${value === "1" ? "set" : "sets"}` : value,
    );
  const rows = [...facts.slice(inHead), ...namesOf(parts).map((label) => ({ label, value: "" }))];
  const { most, step } = sport === "lift" ? LIFTS : SWIMS;
  const hasBody = Object.keys(muscles).length > 0;
  const ink = { fill: colors.onNow, fontFamily: FONT.bold };
  const soft = { fill: colors.onNow2, fontFamily: FONT.medium };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={said(summary, muscles)}>
      <Svg
        ref={svg}
        width="100%"
        style={styles.picture}
        viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`}
      >
        <Rect width={PICTURE.width} height={PICTURE.height} fill={colors.now} />
        {BANDS.map((color, i) => (
          <Path
            key={color}
            d={`M${790 + i * 62} -30C${820 + i * 62} 170 ${1030 + i * 34} ${230 - i * 30} 1210 ${275 - i * 56}`}
            fill="none"
            stroke={color}
            strokeWidth={46}
          />
        ))}
        <Text x={72} y={136} fontSize={64} {...ink}>
          {cut(name, 22)}
        </Text>
        <Text x={72} y={192} fontSize={38} {...soft}>
          {[date, ...head].join(", ")}
        </Text>
        <Text x={62} y={400} fontSize={190} {...ink}>
          {big.value.toLocaleString("en")}
        </Text>
        <Text x={72} y={466} fontSize={46} {...ink}>
          {unitOf(big)}
        </Text>
        {rows.slice(0, most).map(({ label }, i) => (
          <Text key={`label${i}`} x={72} y={FIRST + i * step} fontSize={34} {...ink}>
            {cut(label, hasBody ? 24 : 44)}
          </Text>
        ))}
        {rows.slice(0, most).map(({ value }, i) => (
          <Text key={`value${i}`} x={72} y={FIRST + 40 + i * step} fontSize={30} {...soft}>
            {value}
          </Text>
        ))}
        {rows.length > most && (
          <Text x={72} y={FIRST + most * step} fontSize={32} {...soft}>
            {`and ${rows.length - most} more`}
          </Text>
        )}
        {hasBody && (
          <>
            <Rect x={560} y={515} width={460} height={420} rx={36} fill={colors.bg} />
            {/* The figures are 535 wide, and here 440 */}
            <G transform="translate(570 535) scale(0.822)">
              <Figure levels={muscles} />
            </G>
          </>
        )}
        {sport === "lift" && (
          <>
            <Rect y={1130} width={PICTURE.width} height={26} fill="#85888d" />
            {PLATES.map(([color, height], i) => (
              <Rect
                key={i}
                x={120 + i * 92}
                y={1143 - height / 2}
                width={62}
                height={height}
                rx={14}
                fill={color}
                stroke="rgba(0,0,0,.25)"
                strokeWidth={3}
              />
            ))}
          </>
        )}
        <Text x={72} y={1310} fontSize={34} {...ink}>
          SparkyLifting
        </Text>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { aspectRatio: PICTURE.width / PICTURE.height },
});
