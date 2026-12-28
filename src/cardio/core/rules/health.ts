/** The health questions. Whoever is not known to be active has no effort 4 or 5 for four weeks. */
import type { Health, HealthAnswers } from "../types";
import { HEALTH } from "../words";

export function health(a: HealthAnswers | null | undefined, today?: number): Health {
  if (!a) return { open: false, max: 3, why: HEALTH.answer };
  if ((a.signs || a.treated) && !a.doctor) return { open: false, max: 3, why: HEALTH.doctor };
  if (a.disease && !a.active && !a.doctor) return { open: false, max: 3, why: HEALTH.doctor };
  if (a.pregnant || a.birth) return { open: true, max: 3, why: HEALTH.birth };
  if (a.disease && !a.doctor) return { open: true, max: 3, why: HEALTH.disease };
  const over = today !== undefined && a.day !== undefined && today - a.day >= 28;
  if (!a.active && !over) return { open: true, max: 3, why: HEALTH.fourWeeks };
  return { open: true, max: 5, why: HEALTH.open };
}
