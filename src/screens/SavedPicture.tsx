/**
 * The picture of a saved workout, as it is on the screen and as it is shared. It is one drawing, so
 * the shared one has nothing that the screen doesn't show.
 */
import type { Ref } from "react";
import { StyleSheet, View } from "react-native";
import { Path, Rect, Svg, Text } from "react-native-svg";
import { PARTS } from "../core/poolParts";
import type { SavedSummary } from "../core/saved";
import { FONT, useTheme } from "../theme";

export const PICTURE = { width: 1080, height: 1350 };

const ROWS = 8;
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
export function said({ name, date, big, facts, parts }: SavedSummary): string {
  return [
    `${name}, ${date}`,
    `${big.value.toLocaleString("en")} ${big.unit}`,
    ...facts.map(({ label, value }) => `${label} ${value}`),
    ...parts.map((part) => PARTS[part].name),
  ].join(", ");
}

export function SavedPicture({ summary, svg }: { summary: SavedSummary; svg: Ref<Svg> }) {
  const { colors } = useTheme();
  const { sport, name, date, big, facts, parts } = summary;
  const rows = [...facts, ...parts.map((part) => ({ label: PARTS[part].name, value: "" }))];
  const shown = rows.slice(0, ROWS);
  const ink = { fill: colors.onNow, fontFamily: FONT.bold };
  const soft = { fill: colors.onNow2, fontFamily: FONT.medium };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={said(summary)}>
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
          {date}
        </Text>
        <Text x={62} y={400} fontSize={190} {...ink}>
          {big.value.toLocaleString("en")}
        </Text>
        <Text x={72} y={466} fontSize={46} {...ink}>
          {big.unit}
        </Text>
        {shown.map(({ label, value }, i) => (
          <Text key={`label${i}`} x={72} y={570 + i * 60} fontSize={36} {...ink}>
            {cut(label, 22)}
          </Text>
        ))}
        {shown.map(({ value }, i) => (
          <Text
            key={`value${i}`}
            x={1008}
            y={570 + i * 60}
            fontSize={32}
            textAnchor="end"
            {...soft}
          >
            {value}
          </Text>
        ))}
        {rows.length > ROWS && (
          <Text x={72} y={570 + ROWS * 60} fontSize={34} {...soft}>
            {`and ${rows.length - ROWS} more`}
          </Text>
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
