/** Numbers in words, for the builder. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** "1 set", "2 sets" */
export const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** "1 minute 30 seconds" */
export function timeSaid(seconds: number): string {
  const [minutes, left] = [Math.floor(seconds / 60), Math.floor(seconds % 60)];
  const parts = [minutes && counted(minutes, "minute"), left && counted(left, "second")];
  return parts.filter(Boolean).join(" ") || "0 seconds";
}
