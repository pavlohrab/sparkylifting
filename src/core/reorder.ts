/** Where a dragged row of a list lands, and how far each row moves to show it. */

/** Rows next to each other with the same group, such as a superset, move as one. */
export type DragRow = { height: number; group: number | null };

export type Dragged = {
  /** The old places of the rows, in their new order. */
  order: number[];
  /** Of each row, how far it is drawn from where it is. */
  shifts: number[];
  /** The same once it is let go, with the dragged ones in their new places. */
  places: number[];
  /** The rows under the finger, by their old places. */
  lifted: number[];
  /** Where the first of them is drawn, from the top of the list. */
  top: number;
};

const sum = (rows: DragRow[], list: number[]) =>
  list.reduce((all, at) => all + rows[at]!.height, 0);

/** `wanted` is where the finger has the top of what is dragged, from the top of the list. */
export function dragRows(rows: DragRow[], index: number, wanted: number): Dragged {
  const all = rows.map((_, at) => at);
  const blocks: number[][] = [];
  rows.forEach(({ group }, at) => {
    if (group !== null && rows[at - 1]?.group === group) blocks.at(-1)!.push(at);
    else blocks.push([at]);
  });
  const from = blocks.findIndex((block) => block.includes(index));
  const lifted = blocks[from];
  if (!lifted) {
    const none = all.map(() => 0);
    return { order: all, shifts: none, places: none, lifted: [], top: 0 };
  }

  const topOf = (list: number[]) => sum(rows, all.slice(0, list[0]));
  const height = sum(rows, lifted);
  // Half of it may leave the list at either end
  const top = Math.min(Math.max(wanted, -height / 2), sum(rows, all) - height / 2);
  // It passes a neighbor when its front edge is past the middle of that one
  const isBefore = (block: number[], at: number) => {
    const middle = topOf(block) + sum(rows, block) / 2;
    return at < from ? top >= middle : top + height > middle;
  };
  const others = blocks.filter((block) => block !== lifted);
  const place = blocks.filter((block, at) => at !== from && isBefore(block, at)).length;
  const order = others.toSpliced(place, 0, lifted).flat();
  const places = all.map(
    (at) => sum(rows, order.slice(0, order.indexOf(at))) - sum(rows, all.slice(0, at)),
  );
  const shifts = places.map((place, at) => (lifted.includes(at) ? top - topOf(lifted) : place));
  return { order, shifts, places, lifted, top };
}
