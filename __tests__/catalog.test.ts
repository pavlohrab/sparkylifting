import {
  byId,
  CATALOG,
  EQUIPMENT,
  MUSCLES,
} from '../src/catalog/types';

/** The common exercises, the most common first. */
const COMMON = `barbell-bench-press barbell-back-squat barbell-deadlift
  lat-pulldown dumbbell-bench-press dumbbell-lateral-raise leg-press
  leg-extension barbell-romanian-deadlift seated-leg-curl lying-leg-curl
  pull-up push-up dumbbell-curl barbell-curl dumbbell-hammer-curl
  cable-triceps-pushdown cable-rope-triceps-pushdown cable-seated-row
  barbell-bent-over-row dumbbell-single-arm-row dumbbell-incline-bench-press
  barbell-incline-bench-press machine-chest-press pec-deck-fly
  cable-standing-chest-fly dumbbell-fly dumbbell-shoulder-press
  dumbbell-seated-shoulder-press barbell-overhead-press
  machine-shoulder-press dumbbell-arnold-press cable-lateral-raise
  machine-lateral-raise cable-face-pull dumbbell-reverse-fly
  barbell-hip-thrust machine-hip-thrust hack-squat dumbbell-goblet-squat
  dumbbell-bulgarian-split-squat dumbbell-walking-lunge
  dumbbell-forward-lunge dumbbell-romanian-deadlift
  machine-standing-calf-raise seated-calf-raise chin-up assisted-pull-up
  machine-lat-pulldown machine-seated-row machine-t-bar-row
  cable-straight-arm-pulldown barbell-shrug dumbbell-shrug ez-bar-curl
  ez-bar-preacher-curl dumbbell-incline-curl cable-curl
  cable-overhead-triceps-extension barbell-lying-triceps-extension
  dumbbell-overhead-triceps-extension barbell-close-grip-bench-press
  triceps-dip chest-dip bench-dip barbell-front-squat barbell-sumo-deadlift
  trap-bar-deadlift glute-bridge bodyweight-squat machine-hip-abduction
  machine-hip-adduction plank side-plank crunch cable-kneeling-crunch
  hanging-leg-raise hanging-knee-raise ab-wheel-rollout russian-twist dead-bug
  cable-pallof-press back-extension superman kettlebell-swing
  nordic-hamstring-curl bodyweight-standing-calf-raise`.split(/\s+/);

describe('the exercise catalog', () => {
  it('holds 1,157 exercises with unique ids', () => {
    expect(CATALOG).toHaveLength(1157);
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(1157);
  });

  it('uses only known muscles and equipment', () => {
    const muscles = CATALOG.flatMap((e) => [...e.primary, ...e.secondary]);
    const equipment = CATALOG.flatMap((e) => e.equipment);
    expect(muscles.filter((m) => !MUSCLES.includes(m))).toEqual([]);
    expect(equipment.filter((q) => !EQUIPMENT.includes(q))).toEqual([]);
  });

  it('finds the muscles of the barbell bench press', () => {
    const bench = byId('barbell-bench-press');
    expect(bench?.primary).toEqual(['chest']);
    expect(bench?.secondary).toEqual(['front-delts', 'triceps']);
  });

  it('ranks the 87 common exercises and no other', () => {
    expect(COMMON).toHaveLength(87);
    expect(COMMON.filter((id) => !((byId(id)?.rank ?? 0) > 0))).toEqual([]);
    const others = CATALOG.filter((e) => !COMMON.includes(e.id));
    expect(others).toHaveLength(1157 - 87);
    expect(others.filter((e) => e.rank !== 0)).toEqual([]);
  });

  it('keeps a missing pattern as null', () => {
    const rotation = byId('band-external-rotation');
    expect(rotation?.pattern).toBeNull();
    expect(rotation?.mechanic).toBe('isolation');
  });

  it('holds the whole record of the barbell bench press', () => {
    // Copied by hand from the dataset at commit 02e4fd1.
    expect(byId('barbell-bench-press')).toEqual({
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: ['Bench Press'],
      equipment: ['barbell', 'bench'],
      primary: ['chest'],
      secondary: ['front-delts', 'triceps'],
      pattern: 'horizontal-push',
      mechanic: 'compound',
      laterality: 'bilateral',
      category: 'strength',
      metrics: ['weight', 'reps'],
      steps: [
        'Lie on the bench with your feet planted and take a full overhand grip just outside shoulder width.',
        'Set your shoulder blades against the bench, brace your trunk and unrack the bar over your shoulders.',
        'Lower the bar smoothly to your mid-to-lower chest with your elbows angled roughly 45 degrees from your torso.',
        'Drive the bar up and slightly back over your shoulders until your arms extend fully.',
      ],
      tips: [
        'Keep your upper back and glutes anchored to the bench with your wrists stacked directly over your elbows.',
        'Touch your chest under control without bouncing the bar upward.',
      ],
      rank: 40,
    });
  });

  it('ranks a common exercise by its place in the list', () => {
    expect(byId('barbell-bench-press')?.rank).toBeCloseTo(40);
    expect(byId('bodyweight-standing-calf-raise')?.rank).toBeCloseTo(14.2);
    COMMON.forEach((id, i) => {
      expect(byId(id)?.rank).toBeCloseTo(40 - 0.3 * i);
    });
  });

  it('keeps the records in the order of their ids', () => {
    const ids = CATALOG.map((e) => e.id);
    expect(ids).toEqual([...ids].sort());
  });

  // In the dataset all 1,157 exercises have a name, steps and tips.
  it('gives every exercise a name, steps and tips', () => {
    const blank = (lines: string[]) =>
      lines.length === 0 || lines.some((line) => !line.trim());
    const without = (test: (e: (typeof CATALOG)[number]) => boolean) =>
      CATALOG.filter(test).map((e) => e.id);
    expect(without((e) => !e.name.trim())).toEqual([]);
    expect(without((e) => blank(e.steps))).toEqual([]);
    expect(without((e) => blank(e.tips))).toEqual([]);
  });
});
