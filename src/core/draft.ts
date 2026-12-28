/**
 * The edits of the exercises of a routine. A superset is two neighbors with the same number.
 * No function changes the list it gets, so Undo is the list from before. An index outside
 * the list changes nothing.
 */
import type { RoutineExercise } from "./routineTypes";

/** The same list, with every group as two neighbors. An import can bring others: of three, the first two stay. */
export function onlyPairs(list: RoutineExercise[]): RoutineExercise[] {
  return list.map((exercise, index) => {
    const group = exercise.supersetGroup;
    if (group === null) return exercise;
    const [first = 0, second] = list.flatMap((other, at) =>
      other.supersetGroup === group ? [at] : [],
    );
    const isPair = second === first + 1 && index <= second;
    return isPair ? exercise : { ...exercise, supersetGroup: null };
  });
}

/** A superset is one block, and every other exercise is its own. */
function blocksOf(list: RoutineExercise[]): RoutineExercise[][] {
  const blocks: RoutineExercise[][] = [];
  for (const exercise of list) {
    const last = blocks.at(-1);
    const group = exercise.supersetGroup;
    if (group !== null && last?.[0]?.supersetGroup === group) last.push(exercise);
    else blocks.push([exercise]);
  }
  return blocks;
}

function unusedGroup(list: RoutineExercise[]): number {
  let group = 1;
  while (list.some((exercise) => exercise.supersetGroup === group)) group++;
  return group;
}

/** At the end, in the order given, and in no superset. */
export function addExercises(list: RoutineExercise[], added: RoutineExercise[]): RoutineExercise[] {
  return [...onlyPairs(list), ...added.map((exercise) => ({ ...exercise, supersetGroup: null }))];
}

/** The partner of a removed exercise is left alone. */
export function removeExercise(list: RoutineExercise[], index: number): RoutineExercise[] {
  if (!list[index]) return list;
  return onlyPairs(onlyPairs(list).filter((_, at) => at !== index));
}

/** One place up or down. A superset moves as a pair, and others pass it as one. */
export function moveExercise(
  list: RoutineExercise[],
  index: number,
  by: -1 | 1,
): RoutineExercise[] {
  const pairs = onlyPairs(list);
  const exercise = pairs[index];
  if (!exercise) return list;
  const blocks = blocksOf(pairs);
  let end = 0;
  const from = blocks.findIndex((block) => (end += block.length) > index);
  const block = blocks[from];
  const passed = blocks[from + by];
  if (block && passed) {
    blocks[from] = passed;
    blocks[from + by] = block;
  }
  return blocks.flat();
}

/** Takes its superset apart, or joins it with the next exercise if that one has no partner. */
export function toggleSuperset(list: RoutineExercise[], index: number): RoutineExercise[] {
  const pairs = onlyPairs(list);
  const chosen = pairs[index];
  if (!chosen) return list;
  const { supersetGroup } = chosen;
  if (supersetGroup !== null) {
    return pairs.map((exercise) =>
      exercise.supersetGroup === supersetGroup ? { ...exercise, supersetGroup: null } : exercise,
    );
  }
  if (pairs[index + 1]?.supersetGroup !== null) return pairs;
  const group = unusedGroup(pairs);
  return pairs.map((exercise, at) =>
    at === index || at === index + 1 ? { ...exercise, supersetGroup: group } : exercise,
  );
}
