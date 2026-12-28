/**
 * Which plates go on each side of the bar.
 */

const BAR_KG = 20;
/** The heaviest first. */
const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

/** We count in hundredths of a kg, which are whole numbers and add up without rounding mistakes. */
export const hundredths = (kg: number): number => Math.round(kg * 100);

/** `leftoverKg` is what the plates can't make up on each side. `null` when `kg` is below the bar. */
export function platesPerSide(
  kg: number,
  barKg: number = BAR_KG,
): { plates: number[]; leftoverKg: number } | null {
  let left = (hundredths(kg) - hundredths(barKg)) / 2;
  if (left < 0) return null;
  const plates: number[] = [];
  for (const plate of PLATES_KG) {
    for (; left >= hundredths(plate); left -= hundredths(plate)) plates.push(plate);
  }
  return { plates, leftoverKg: left / 100 };
}
