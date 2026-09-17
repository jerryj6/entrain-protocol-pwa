export const RATE_DEFAULT = 17.5;
export const LEVEL_NAMES = ['Quiet', 'Medium', 'Loud'] as const;
export function clampRate(value: number): number {
  return Number.isFinite(value) ? Math.round(Math.max(15, Math.min(20, value)) * 2) / 2 : RATE_DEFAULT;
}
