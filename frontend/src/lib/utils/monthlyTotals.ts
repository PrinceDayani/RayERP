const MONTHS = 6;
const DAY_MS = 86_400_000;

export interface MonthlyTotals {
  /** Running total at the end of each of the last six months; the last point is now. */
  series: number[];
  /** Growth over the last 30 days, or null when nothing existed before then. */
  changePct: number | null;
}

/** History of a list, derived from when each of its records was created. */
export function monthlyTotals(createdAt: (string | Date | undefined)[]): MonthlyTotals {
  const times = createdAt.map(value => (value ? new Date(value).getTime() : NaN)).filter(Number.isFinite);
  const now = new Date();
  const totalAt = (at: number) => times.filter(time => time <= at).length;

  const series = Array.from({ length: MONTHS }, (_, i) =>
    totalAt(i === MONTHS - 1 ? now.getTime() : new Date(now.getFullYear(), now.getMonth() - MONTHS + 2 + i, 1).getTime() - 1));
  const before = totalAt(now.getTime() - 30 * DAY_MS);
  return { series, changePct: before ? Math.round(((times.length - before) / before) * 1000) / 10 : null };
}
