/** A drawing as a PNG in the cache folder, and then the share sheet of the phone. */
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import type { Svg } from "react-native-svg";

/** The drawing has no error of its own, so without an end the button would stay dead. */
const DRAWN_IN_MS = 5000;

export async function sharePicture(svg: Svg, width: number, height: number): Promise<void> {
  const png = await new Promise<string>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error("The drawing took too long")), DRAWN_IN_MS);
    svg.toDataURL(
      (data) => {
        clearTimeout(late);
        resolve(data);
      },
      { width, height },
    );
  });
  if (!png) throw new Error("The drawing gave no picture");
  // One name for every workout, so the cache keeps only the last one
  const file = new File(Paths.cache, "workout.png");
  file.write(png, { encoding: "base64" });
  await shareAsync(file.uri, { mimeType: "image/png", dialogTitle: "Share picture" });
}
