import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
} from "react-native-reanimated";
import { Circle, G, Path, Rect, Svg, Text } from "react-native-svg";
import { FONT, useTheme } from "../theme";

// The equipment keeps its own colors in both themes. Drawings are 160 by 120, and bars and
// mats reach beyond that, so the box is 200 wide.
const BOX = "-20 0 200 120";
const STEEL = "#85888d";
const SLEEVE = "#5f6267";
const BLACK = "#131416";
const DARK = "#2b2e33";
const RED = "#d5281c";
const YELLOW = "#f2c51d";
const GREEN = "#1b8a4d";
const BLUE = "#1257c9";
const WOOD = "#c98d4e";
const STRAP = "#ffc81a";
const CHALK = "#eceff3";
const ALUMINIUM = "#9aa3af";
/** The two colors of a number, on a dark plate and on a light one. */
const WHITE_INK = "#fff";
const BLACK_INK = "#12161c";
const RING = "rgba(0,0,0,.28)";
/** Around the black parts, which a dark background would swallow. */
const LIGHT_RING = "rgba(255,255,255,.4)";

// Color, size and color of the number.
const PLATES = {
  25: [RED, 54, WHITE_INK],
  20: [BLUE, 54, WHITE_INK],
  15: [YELLOW, 46, BLACK_INK],
  10: [GREEN, 38, WHITE_INK],
  5: [CHALK, 30, BLACK_INK],
  1.25: [ALUMINIUM, 20, BLACK_INK],
} as const;

type PlateShape = {
  kg: number;
  x: number;
  width: number;
  height: number;
  color: string;
  ink: string;
};

/** The right side from `from` outwards, and the same again on the left. */
function load(from: number, ...weights: (keyof typeof PLATES)[]) {
  let x = from;
  const right = weights.map((kg): PlateShape => {
    const [color, size, ink] = PLATES[kg];
    const plate = { kg, x, width: 10 + size * 0.13, height: size * 1.9, color, ink };
    x += plate.width + 2.5;
    return plate;
  });
  return [right, right.map((plate) => ({ ...plate, x: 160 - plate.x - plate.width }))] as const;
}

/** 102.5 kg, which Welcome shows too. */
export const BARBELL = load(116, 25, 15, 1.25);

export function BarSteel() {
  return (
    <>
      <Rect x={-20} y={57} width={200} height={6} fill={STEEL} />
      <Rect x={112} y={53} width={68} height={14} rx={2} fill={SLEEVE} />
      <Rect x={46} y={51} width={5} height={18} rx={2} fill={SLEEVE} />
      <Rect x={109} y={51} width={5} height={18} rx={2} fill={SLEEVE} />
      <Rect x={-20} y={53} width={68} height={14} rx={2} fill={SLEEVE} />
    </>
  );
}

function Marking({ x, y, size, ink, turn = 0, children }: MarkingProps) {
  return (
    <Text
      x={x}
      y={y}
      fontFamily={FONT.bold}
      fontSize={size}
      fill={ink}
      textAnchor="middle"
      alignmentBaseline="central"
      rotation={turn}
      origin={[x, y]}
    >
      {children}
    </Text>
  );
}
type MarkingProps = {
  x: number;
  y: number;
  size: number;
  ink: string;
  turn?: number;
  children: number;
};

export function Plate({ kg, x, width, height, color, ink }: PlateShape) {
  return (
    <G>
      <Rect
        x={x}
        y={60 - height / 2}
        width={width}
        height={height}
        rx={4}
        fill={color}
        stroke={RING}
      />
      <Marking x={x + width / 2} y={60} size={8.5} ink={ink} turn={90}>
        {kg}
      </Marking>
    </G>
  );
}

// How a part comes in. Each starts away from its place and springs into it.
type Step = "translateX" | "translateY" | "rotate" | "scaleX";
/** From a value to rest, over a second value `[when, value]` if there is one. */
type Track = [step: Step, from: number, via?: [number, number]];
type Move = { tracks: Track[]; fade?: true; ms?: number };
const MOVES = {
  in: { tracks: [["translateX", 70]], fade: true },
  inLeft: { tracks: [["translateX", -70]], fade: true },
  drop: { tracks: [["translateY", -30]] },
  lift: { tracks: [["translateY", 14]] },
  swing: { tracks: [["rotate", -16, [0.45, 6]]], ms: 750 },
  roll: {
    tracks: [
      ["translateX", 60],
      ["rotate", 130],
    ],
    fade: true,
    ms: 600,
  },
  stretch: { tracks: [["scaleX", 0.45]] },
  bounce: { tracks: [["translateY", -34, [0.6, 5]]] },
} satisfies Record<string, Move>;

type Part = {
  move: keyof typeof MOVES;
  art: ReactNode;
  /** The point it turns or stretches around, in the units of the drawing. */
  around?: [number, number];
  /** Which in the row it is. Each one starts a little later. */
  nth?: number;
};

function Moving({ move, art, around = [80, 60], nth = 0, scale }: Part & { scale: number }) {
  const reduced = useReducedMotion();
  const done = useSharedValue(reduced ? 1 : 0);
  const { tracks, fade, ms = 500 }: Move = MOVES[move];
  useEffect(() => {
    if (reduced) return;
    done.set(withDelay(nth * 70, withSpring(1, { duration: ms, dampingRatio: 0.5 })));
  }, [reduced, done, nth, ms]);
  const style = useAnimatedStyle(() => {
    const p = done.value;
    const transform = tracks.map(([step, from, via]) => {
      const rest = step === "scaleX" ? 1 : 0;
      let value = from + (rest - from) * p;
      if (via) {
        const [when, there] = via;
        value =
          p < when
            ? from + ((there - from) * p) / when
            : there + ((rest - there) * (p - when)) / (1 - when);
      }
      if (step === "rotate") return { rotate: `${value}deg` };
      if (step === "scaleX") return { scaleX: value };
      return { [step]: value * scale };
    });
    return { opacity: fade ? Math.min(1, Math.max(0, p)) : 1, transform };
  });
  const origin = [(around[0] + 20) * scale, around[1] * scale, 0];
  return (
    <Animated.View
      testID="gear-move"
      style={[StyleSheet.absoluteFill, { transformOrigin: origin }, style]}
    >
      <Svg width="100%" height="100%" viewBox={BOX}>
        {art}
      </Svg>
    </Animated.View>
  );
}

type Drawing = { still?: ReactNode; parts: Part[] };

/** The plates of both sides, which slide on from outside. */
function plateParts(sides: ReturnType<typeof load>): Part[] {
  return sides.flatMap((side, left) =>
    side.map((plate, nth): Part => {
      return { move: left ? "inLeft" : "in", nth, art: <Plate {...plate} /> };
    }),
  );
}

const barbell = (): Drawing => ({ still: <BarSteel />, parts: plateParts(BARBELL) });

const ezBar = (): Drawing => ({
  still: (
    <Path
      d="M-10 60H52L62 50L74 68H86L98 50L108 60H170"
      fill="none"
      stroke={STEEL}
      strokeWidth={6}
      strokeLinejoin="round"
    />
  ),
  parts: plateParts(load(114, 10, 5)),
});

const trapBar = (): Drawing => ({
  still: (
    <Path
      d="M20 60H46L62 34H98L114 60L98 86H62L46 60M114 60H140"
      fill="none"
      stroke={STEEL}
      strokeWidth={6}
      strokeLinejoin="round"
    />
  ),
  parts: plateParts(load(118, 20)),
});

const smith = (): Drawing => ({
  still: (
    <>
      <Rect x={50} y={0} width={7} height={120} fill={STEEL} />
      <Rect x={103} y={0} width={7} height={120} fill={STEEL} />
    </>
  ),
  parts: [
    {
      move: "drop",
      art: (
        <>
          <Rect x={-20} y={57} width={200} height={6} fill={SLEEVE} />
          <Rect x={46} y={48} width={15} height={24} rx={4} fill={SLEEVE} />
          <Rect x={99} y={48} width={15} height={24} rx={4} fill={SLEEVE} />
        </>
      ),
    },
    ...plateParts(load(118, 20)),
  ],
});

// No number on a dumbbell, a kettlebell or a ball, which would read as the weight to take.
const dumbbell = (): Drawing => {
  const head = (x: number) => (
    <Path d={`M${x} 36l9-9h14l9 9v48l-9 9h-14l-9-9z`} fill={BLUE} stroke={RING} />
  );
  return {
    still: (
      <>
        <Rect x={50} y={53} width={60} height={14} rx={5} fill={STEEL} />
        <Path
          d="M60 53v14M68 53v14M76 53v14M84 53v14M92 53v14M100 53v14"
          stroke={SLEEVE}
          strokeWidth={1.5}
        />
      </>
    ),
    parts: [
      { move: "inLeft", art: head(18) },
      { move: "in", art: head(110) },
    ],
  };
};

const kettlebell = (): Drawing => ({
  parts: [
    {
      move: "swing",
      around: [80, 16],
      art: (
        <>
          <Path
            d="M58 52C50 22 60 12 80 12s30 10 22 40"
            fill="none"
            stroke={YELLOW}
            strokeWidth={11}
            strokeLinecap="round"
          />
          <Path
            d="M80 40c26 0 38 16 38 36 0 16-9 26-18 32H60c-9-6-18-16-18-32 0-20 12-36 38-36z"
            fill={YELLOW}
            stroke={RING}
          />
          <Circle cx={80} cy={74} r={20} fill="#fff" fillOpacity={0.92} />
        </>
      ),
    },
  ],
});

/** A weight stack with the pin below the eighth plate, which the cable lifts off the rest. */
const stack = (edge: string): Drawing => {
  const rows = Array.from({ length: 11 }, (_, i) => i);
  const row = (i: number, up: boolean) => (
    <Rect
      key={i}
      x={44}
      y={8 + i * 8.2 + (up ? 0 : 14)}
      width={72}
      height={7.2}
      rx={2}
      fill={up ? DARK : STEEL}
      stroke={up ? edge : RING}
    />
  );
  return {
    still: (
      <>
        <Rect x={54} y={0} width={3} height={120} fill={STEEL} />
        <Rect x={103} y={0} width={3} height={120} fill={STEEL} />
        <Rect x={78.5} y={0} width={3} height={14} fill={SLEEVE} />
        {rows.slice(8).map((i) => row(i, false))}
      </>
    ),
    parts: [
      {
        move: "lift",
        art: (
          <>
            <Rect x={78.5} y={-30} width={3} height={40} fill={SLEEVE} />
            {rows.slice(0, 8).map((i) => row(i, true))}
            <Rect x={104} y={66.5} width={30} height={5} rx={2.5} fill={RED} />
            <Circle cx={137} cy={69} r={6} fill={RED} stroke={RING} />
          </>
        ),
      },
    ],
  };
};

const plate = (): Drawing => ({
  parts: [
    {
      move: "roll",
      art: (
        <>
          <Circle cx={80} cy={60} r={50} fill={GREEN} stroke={RING} />
          <Circle cx={80} cy={60} r={39} fill="none" stroke={RING} strokeWidth={2} />
          <Circle cx={80} cy={60} r={8} fill={STEEL} stroke={RING} />
          <Marking x={80} y={34} size={17} ink={WHITE_INK}>
            {10}
          </Marking>
        </>
      ),
    },
  ],
});

const ball = (edge: string): Drawing => ({
  parts: [
    {
      move: "bounce",
      art: (
        <>
          <Circle cx={80} cy={66} r={42} fill={DARK} stroke={edge} />
          <Path
            d="M80 24v84M38 66h84M50 38c18 16 42 16 60 0M50 94c18-16 42-16 60 0"
            fill="none"
            stroke="#fff"
            strokeOpacity={0.28}
            strokeWidth={2.5}
          />
          <Circle cx={80} cy={66} r={17} fill={STRAP} />
        </>
      ),
    },
  ],
});

const band = (edge: string): Drawing => ({
  still: <Circle cx={22} cy={60} r={9} fill="none" stroke={SLEEVE} strokeWidth={6} />,
  parts: [
    {
      move: "stretch",
      around: [31, 60],
      art: (
        <>
          <Path
            d="M31 53C60 44 100 44 134 53M31 67C60 76 100 76 134 67"
            fill="none"
            stroke={GREEN}
            strokeWidth={8}
            strokeLinecap="round"
          />
          <Rect x={130} y={44} width={13} height={32} rx={6} fill={BLACK} stroke={edge} />
        </>
      ),
    },
  ],
});

const rings = (): Drawing => ({
  parts: [
    {
      move: "swing",
      around: [80, 0],
      art: (
        <>
          <Path d="M50 -10V54M110 -10V54" stroke={STRAP} strokeWidth={8} />
          <Path d="M50 -10V54M110 -10V54" stroke={RING} strokeWidth={1} />
          <Circle cx={50} cy={76} r={22} fill="none" stroke={WOOD} strokeWidth={9} />
          <Circle cx={110} cy={76} r={22} fill="none" stroke={WOOD} strokeWidth={9} />
        </>
      ),
    },
  ],
});

const wheel = (edge: string): Drawing => ({
  parts: [
    {
      move: "roll",
      around: [80, 66],
      art: (
        <>
          <Circle cx={80} cy={66} r={38} fill={DARK} stroke={edge} />
          <Circle cx={80} cy={66} r={25} fill={RED} />
          <Path d="M80 41v50M55 66h50" stroke="#fff" strokeOpacity={0.35} strokeWidth={4} />
          <Rect x={26} y={60} width={108} height={12} rx={6} fill={SLEEVE} />
        </>
      ),
    },
  ],
});

const pullUpBar = (edge: string): Drawing => ({
  still: (
    <>
      <Rect x={18} y={0} width={8} height={34} fill={SLEEVE} />
      <Rect x={134} y={0} width={8} height={34} fill={SLEEVE} />
      <Rect x={6} y={28} width={148} height={11} rx={5.5} fill={STEEL} stroke={RING} />
    </>
  ),
  parts: [
    {
      move: "lift",
      art: (
        <>
          <Path
            d="M52 24h16a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H52a5 5 0 0 1-5-5V29a5 5 0 0 1 5-5zM92 24h16a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H92a5 5 0 0 1-5-5V29a5 5 0 0 1 5-5z"
            fill={BLACK}
            stroke={edge}
          />
          <Path
            d="M60 62v34M100 62v34M52 72l8-10 8 10M92 72l8-10 8 10"
            fill="none"
            stroke={GREEN}
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ),
    },
  ],
});

const dips = (edge: string): Drawing => ({
  still: (
    <Path
      d="M20 112V44H92M68 112V30H140"
      fill="none"
      stroke={STEEL}
      strokeWidth={8}
      strokeLinejoin="round"
    />
  ),
  parts: [
    {
      move: "in",
      art: (
        <>
          <Rect x={44} y={37} width={40} height={14} rx={6} fill={BLACK} stroke={edge} />
          <Rect x={92} y={23} width={40} height={14} rx={6} fill={BLACK} stroke={edge} />
        </>
      ),
    },
  ],
});

const mat = (): Drawing => ({
  parts: [
    {
      move: "stretch",
      around: [4, 93],
      art: (
        <>
          <Path d="M18 84H128l14 18H4z" fill={BLUE} stroke={RING} />
          <Path d="M24 90H124M20 96H130" stroke="#fff" strokeOpacity={0.25} strokeWidth={2} />
        </>
      ),
    },
    {
      move: "in",
      nth: 1,
      art: (
        <>
          <Circle cx={136} cy={84} r={17} fill={BLUE} stroke={RING} />
          <Circle
            cx={136}
            cy={84}
            r={10}
            fill="none"
            stroke="#fff"
            strokeOpacity={0.45}
            strokeWidth={2.5}
          />
          <Circle
            cx={136}
            cy={84}
            r={4}
            fill="none"
            stroke="#fff"
            strokeOpacity={0.45}
            strokeWidth={2}
          />
        </>
      ),
    },
  ],
});

const DRAWINGS = {
  bar: barbell,
  ez: ezBar,
  trap: trapBar,
  smith,
  dumbbell,
  kettlebell,
  stack,
  plate,
  ball,
  band,
  mat,
  pullup: pullUpBar,
  dips,
  rings,
  wheel,
} satisfies Record<string, (edge: string) => Drawing>;

/** The words of the catalog that have a drawing. */
const KINDS = new Map<string, keyof typeof DRAWINGS>([
  ["barbell", "bar"],
  ["ez-bar", "ez"],
  ["trap-bar", "trap"],
  ["smith-machine", "smith"],
  ["dumbbell", "dumbbell"],
  ["kettlebell", "kettlebell"],
  ["cable-machine", "stack"],
  ["machine", "stack"],
  ["weight-plate", "plate"],
  ["medicine-ball", "ball"],
  ["resistance-band", "band"],
  ["pull-up-bar", "pullup"],
  ["dip-station", "dips"],
  ["gymnastic-rings", "rings"],
  ["suspension-trainer", "rings"],
  ["ab-wheel", "wheel"],
]);

/**
 * The first of the equipment that has a drawing, and the mat for none at all. A screen reader
 * skips it, so the name of the equipment has to stand beside it.
 */
export function Gear({ equipment, large }: { equipment: string[]; large?: boolean }) {
  const { dark } = useTheme();
  const kind = equipment.length
    ? equipment.map((word) => KINDS.get(word)).find((found) => found !== undefined)
    : "mat";
  if (!kind) return null;
  const width = large ? 240 : 100;
  const { still, parts } = DRAWINGS[kind](dark ? LIGHT_RING : RING);
  return (
    <View
      testID={`gear-${kind}`}
      style={{ width, height: width * 0.6 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox={BOX}>
        {still}
      </Svg>
      {parts.map((part, i) => (
        <Moving key={`${kind}${i}`} {...part} scale={width / 200} />
      ))}
    </View>
  );
}
