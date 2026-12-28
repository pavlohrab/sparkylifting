/** Made-up exports of Hevy. */
export const HEADER =
  "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe";

export type HevyRow = {
  title?: string;
  start?: string;
  exercise?: string;
  superset?: string;
  notes?: string;
  set?: number;
  type?: string;
  kg?: number | "";
  reps?: number | "";
  km?: number | "";
  seconds?: number | "";
  rpe?: number | "";
};

const quoted = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export function hevyRow(r: HevyRow = {}): string {
  const start = r.start ?? "27 Dec 2026, 10:05";
  const values = [
    r.title ?? "Push day",
    start,
    start,
    "",
    r.exercise ?? "Bench Press (Barbell)",
    r.superset ?? "",
    r.notes ?? "",
    r.set ?? 0,
    r.type ?? "normal",
    r.kg ?? 40,
    r.reps ?? 8,
    r.km ?? "",
    r.seconds ?? "",
    r.rpe ?? "",
  ];
  return values.map(quoted).join(",");
}

export const hevyCsv = (...rows: HevyRow[]) => [HEADER, ...rows.map(hevyRow)].join("\n") + "\n";
