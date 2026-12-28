import { Path, Svg } from "react-native-svg";

/** Says that the pool used a muscle. A screen explains it in words. */
export function Wave({ color }: { color: string }) {
  return (
    <Svg testID="wave" width={24} height={10} viewBox="0 0 24 10">
      <Path
        d="M1 6q3 -5 6 0t6 0t6 0t4 -2"
        fill="none"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}
