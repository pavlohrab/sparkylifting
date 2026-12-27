/**
 * The exercise catalog. `catalog.json` is made by `scripts/build-catalog.mjs`, which
 * reads the unions and `EQUIPMENT` from this file and stops at a value they don't have.
 */
import data from './catalog.json';

export type Muscle =
  | 'chest'
  | 'serratus'
  | 'front-delts'
  | 'side-delts'
  | 'rear-delts'
  | 'rotator-cuff'
  | 'lats'
  | 'upper-back'
  | 'traps'
  | 'lower-back'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'hip-flexors'
  | 'glutes'
  | 'abductors'
  | 'adductors'
  | 'quads'
  | 'hamstrings'
  | 'calves'
  | 'shins'
  | 'neck';

export type Pattern =
  | 'horizontal-push'
  | 'vertical-push'
  | 'horizontal-pull'
  | 'vertical-pull'
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'carry'
  | 'trunk-flexion'
  | 'trunk-rotation'
  | 'lateral-flexion'
  | 'anti-extension'
  | 'anti-rotation'
  | 'anti-lateral-flexion';

export type Mechanic = 'compound' | 'isolation';

export type Category =
  'strength' | 'cardio' | 'plyometrics' | 'stretching' | 'mobility';

export type Metric = 'weight' | 'reps' | 'duration' | 'distance';

export type CatalogExercise = {
  id: string;
  name: string;
  aliases: string[];
  equipment: string[];
  primary: Muscle[];
  secondary: Muscle[];
  pattern: Pattern | null;
  mechanic: Mechanic | null;
  laterality: 'bilateral' | 'unilateral' | 'alternating' | null;
  category: Category;
  metrics: Metric[];
  steps: string[];
  tips: string[];
  /** Above 0 for a common exercise, higher for a more common one. */
  rank: number;
};

export const MUSCLES: readonly Muscle[] = [
  'chest',
  'serratus',
  'front-delts',
  'side-delts',
  'rear-delts',
  'rotator-cuff',
  'lats',
  'upper-back',
  'traps',
  'lower-back',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'hip-flexors',
  'glutes',
  'abductors',
  'adductors',
  'quads',
  'hamstrings',
  'calves',
  'shins',
  'neck',
];

export const EQUIPMENT: readonly string[] = [
  'barbell',
  'ez-bar',
  'trap-bar',
  'dumbbell',
  'kettlebell',
  'weight-plate',
  'medicine-ball',
  'stability-ball',
  'bosu-ball',
  'resistance-band',
  'cable-machine',
  'smith-machine',
  'machine',
  'bench',
  'adjustable-bench',
  'preacher-bench',
  'hyperextension-bench',
  'pull-up-bar',
  'dip-station',
  'gymnastic-rings',
  'suspension-trainer',
  'box',
  'ab-wheel',
  'foam-roller',
  'jump-rope',
  'battle-rope',
  'sled',
  'tire',
  'sledgehammer',
  'sandbag',
  'treadmill',
  'stationary-bike',
  'rowing-machine',
  'elliptical',
  'stair-climber',
  'ski-erg',
  'arm-ergometer',
];

export const CATALOG = data as readonly CatalogExercise[];

const BY_ID = new Map(CATALOG.map((exercise) => [exercise.id, exercise]));

export function byId(id: string): CatalogExercise | undefined {
  return BY_ID.get(id);
}
