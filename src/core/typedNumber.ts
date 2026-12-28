/** A number that a person typed, with a comma or a point. `null` for anything else. */
export function typedNumber(text: string): number | null {
  const typed = text.trim().replace(",", ".");
  return /^(\d+(\.\d*)?|\.\d+)$/.test(typed) ? Number(typed) : null;
}
