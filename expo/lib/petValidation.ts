/**
 * Small pure validators for pet input, so a typo can't store nonsense (e.g.
 * 9999 lb or a negative age). Used by the Add Pet flow / local persistence.
 */

export const MAX_AGE_YEARS = 40;
export const MAX_WEIGHT_LB = 400;

// Zero in legacy numeric(…,1) columns means unconfirmed. Only positive
// owner-entered values are measurements. An empty input omits the value.
function readMetric(input: string, max: number): number | undefined {
  const text = input.trim().replace(",", ".");
  if (!text) return undefined;
  if (!/^(?:\d+|\d*\.\d)$/.test(text)) return NaN;
  const value = Number(text);
  return value > 0 && value <= max ? value : NaN;
}

export function profileMetrics(age: string, weight: string) {
  const ageYears = readMetric(age, MAX_AGE_YEARS);
  const weightLb = readMetric(weight, MAX_WEIGHT_LB);
  return { ageYears, weightLb, valid: !Number.isNaN(ageYears) && !Number.isNaN(weightLb) };
}
export const METRIC_HINT = "Leave unknown values blank. Use one decimal at most, such as 0.5 years for six months.";
export const METRIC_ERROR = "Use a positive age up to 40 years and weight up to 400 lb, with at most one decimal, or leave blank.";

function toNumber(n: number | string | undefined): number {
  const v = typeof n === "string" ? parseFloat(n) : n;
  return Number.isFinite(v) ? (v as number) : 0;
}

export function clampAge(years: number | string | undefined): number {
  return Math.max(0, Math.min(MAX_AGE_YEARS, toNumber(years)));
}

export function clampWeight(lb: number | string | undefined): number {
  return Math.max(0, Math.min(MAX_WEIGHT_LB, toNumber(lb)));
}
