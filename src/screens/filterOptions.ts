import { MECHANIC_NAME, MOVEMENTS, MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import type { Filters } from "../core/search";

export const NO_FILTERS: Filters = {
  q: "",
  muscles: [],
  without: [],
  includeHelping: false,
  joints: [],
  plane: null,
  force: null,
  position: null,
  equipment: [],
  patterns: [],
  mechanic: null,
  sides: null,
};

type Many = "equipment" | "joints";
type One = "mechanic" | "sides" | "force" | "position" | "plane";

/** One chip of the sheet Filters. */
export type Option = {
  label: string;
  /** What it says outside its sheet. */
  chip: string;
  on: (filters: Filters) => boolean;
  toggle: (filters: Filters) => Filters;
};

const toggled = <T>(list: readonly T[], one: T): T[] =>
  list.includes(one) ? list.filter((other) => other !== one) : [...list, one];

function many<K extends Many>(key: K, labels: [Filters[K][number], string][]): Option[] {
  return labels.map(([value, label]) => {
    const chosen = (filters: Filters) => filters[key] as (typeof value)[];
    return {
      label,
      chip: label,
      on: (filters) => chosen(filters).includes(value),
      toggle: (filters) => ({ ...filters, [key]: toggled(chosen(filters), value) }),
    };
  });
}

function one<K extends One>(
  key: K,
  labels: [NonNullable<Filters[K]>, string][],
  chip = (label: string) => label,
): Option[] {
  return labels.map(([value, label]) => ({
    label,
    chip: chip(label),
    on: (filters) => filters[key] === value,
    toggle: (filters) => ({ ...filters, [key]: filters[key] === value ? null : value }),
  }));
}

const same = <T extends string>(...names: T[]): [T, string][] => names.map((name) => [name, name]);

const EQUIPMENT = many("equipment", [
  ["barbell", "Barbell"],
  ["dumbbell", "Dumbbell"],
  ["cable", "Cable"],
  ["machine", "Machine"],
  ["kettlebell", "Kettlebell"],
  ["band", "Bands"],
  ["bodyweight", "No equipment"],
  ["station", "Bodyweight with a bar or bench"],
  ["other", "Other"],
]);

/** One chip can stand for more than one movement of the catalog. */
const MOVEMENT = MOVEMENTS.map(({ name, patterns }): Option => {
  const on = (filters: Filters) => patterns.every((one) => filters.patterns.includes(one));
  return {
    label: name,
    chip: name,
    on,
    toggle: (filters) => {
      const others = filters.patterns.filter((one) => !patterns.includes(one));
      return { ...filters, patterns: on(filters) ? others : [...others, ...patterns] };
    },
  };
});

const TYPE = one("mechanic", [
  ["compound", MECHANIC_NAME.compound],
  ["isolation", MECHANIC_NAME.isolation],
]);

export const SECTIONS: readonly { title: string; options: Option[] }[] = [
  { title: "Equipment", options: EQUIPMENT },
  { title: "Movement", options: MOVEMENT },
  { title: "Type", options: TYPE },
  {
    title: "Sides",
    options: one("sides", [
      ["both", "Both sides"],
      ["one", "One side"],
    ]),
  },
  {
    title: "Push or pull",
    options: one("force", [
      ["push", "Push"],
      ["pull", "Pull"],
      ["static", "Hold still"],
    ]),
  },
  {
    title: "Position",
    options: one(
      "position",
      same("Standing", "Seated", "Lying", "Kneeling", "Hanging", "Hands and feet on the floor"),
    ),
  },
  {
    title: "Plane",
    options: one(
      "plane",
      [
        ["sagittal", "Sagittal"],
        ["frontal", "Frontal"],
        ["transverse", "Transverse"],
      ],
      (label) => `${label} plane`,
    ),
  },
  {
    title: "Joint action",
    options: many(
      "joints",
      same(
        "Shoulder flexion",
        "Shoulder extension",
        "Shoulder abduction",
        "Shoulder adduction",
        "Shoulder horizontal adduction",
        "Shoulder horizontal abduction",
        "Shoulder internal rotation",
        "Shoulder external rotation",
        "Elbow flexion",
        "Elbow extension",
        "Wrist flexion",
        "Wrist extension",
        "Shoulder blades together",
        "Shoulder blades up",
        "Hip extension",
        "Hip flexion",
        "Hip abduction",
        "Hip adduction",
        "Knee extension",
        "Knee flexion",
        "Ankle plantar flexion",
        "Ankle dorsiflexion",
        "Spine flexion",
        "Spine extension",
        "Spine rotation",
        "Spine side bending",
      ),
    ),
  },
];

/** On the screen itself, while nothing is typed or chosen. */
export const QUICK: readonly Option[] = [
  ...TYPE.slice(0, 1),
  ...EQUIPMENT.filter(({ label }) => label !== "Kettlebell"),
];

/** A muscle is looked for or left out, never both. */
export function toggleMuscle(filters: Filters, muscle: Muscle, out: boolean): Filters {
  const { muscles, without } = filters;
  const rest = (list: Muscle[]) => list.filter((other) => other !== muscle);
  const next = out ? rest(muscles) : toggled(muscles, muscle);
  return {
    ...filters,
    muscles: next,
    without: out ? toggled(without, muscle) : rest(without),
    // Without a muscle it does nothing, and nobody would see that it is on.
    includeHelping: filters.includeHelping && next.length > 0,
  };
}

/** The filters that are on, each with what is left without it. */
export function chosen(filters: Filters): { label: string; without: Filters }[] {
  const [equipment, ...others] = SECTIONS.map(({ options }) =>
    options
      .filter(({ on }) => on(filters))
      .map(({ chip, toggle }) => ({ label: chip, without: toggle(filters) })),
  );
  const muscles = (list: Muscle[], out: boolean) =>
    list.map((muscle) => ({
      label: out ? `No ${MUSCLE_NAME[muscle]}` : MUSCLE_NAME[muscle],
      without: toggleMuscle(filters, muscle, out),
    }));
  return [
    ...(equipment ?? []),
    ...muscles(filters.muscles, false),
    ...(filters.includeHelping
      ? [{ label: "Helping too", without: { ...filters, includeHelping: false } }]
      : []),
    ...muscles(filters.without, true),
    ...others.flat(),
  ];
}
