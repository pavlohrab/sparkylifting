/** The item at an index that the caller knows is there. */
export function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`No item at ${index} of ${list.length}`);
  return item;
}
