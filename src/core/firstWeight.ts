/** The single that a set stands for, after Epley. Over 12 reps it says too much, so those are left. */
export function singleOf(kg: number, reps: number): number {
  return kg * (1 + Math.min(reps, 12) / 30);
}
