export interface ConfusionCounts {
  readonly hits: number;
  readonly misses: number;
  readonly falseAlarms: number;
  readonly correctRejections: number;
}

export interface SignalDetectionMetrics extends ConfusionCounts {
  readonly hitRate: number;
  readonly falseAlarmRate: number;
  readonly dPrime: number;
  readonly criterion: number;
}

export function xorshift32(seed: number): () => number {
  let state = seed | 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

export function shuffledBooleanSchedule(trials: number, presentFraction: number, seed: number): boolean[] {
  const n = Math.max(2, Math.floor(trials));
  const presentCount = Math.max(1, Math.min(n - 1, Math.round(n * presentFraction)));
  const values = Array.from({ length: n }, (_, i) => i < presentCount);
  const random = xorshift32(seed);
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = values[i];
    const b = values[j];
    if (a === undefined || b === undefined) continue;
    values[i] = b;
    values[j] = a;
  }
  return values;
}

export function inverseNormalCdf(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError('p must be in (0, 1)');
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const high = 1 - low;
  const poly = (coefficients: readonly number[], x: number): number => coefficients.reduce((acc, coefficient) => acc * x + coefficient, 0);
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return poly(c, q) / (poly([...d, 1], q));
  }
  if (p <= high) {
    const q = p - 0.5;
    const r = q * q;
    return (poly(a, r) * q) / (poly([...b, 1], r));
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(poly(c, q) / poly([...d, 1], q));
}

export function signalDetectionMetrics(counts: ConfusionCounts): SignalDetectionMetrics {
  const signalTrials = counts.hits + counts.misses;
  const noiseTrials = counts.falseAlarms + counts.correctRejections;
  if (signalTrials <= 0 || noiseTrials <= 0) throw new Error('Both signal and noise trials are required');
  const hitRate = (counts.hits + 0.5) / (signalTrials + 1);
  const falseAlarmRate = (counts.falseAlarms + 0.5) / (noiseTrials + 1);
  const zHit = inverseNormalCdf(hitRate);
  const zFalse = inverseNormalCdf(falseAlarmRate);
  return {
    ...counts,
    hitRate,
    falseAlarmRate,
    dPrime: zHit - zFalse,
    criterion: -0.5 * (zHit + zFalse)
  };
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? null;
  const left = sorted[middle - 1];
  const right = sorted[middle];
  return left === undefined || right === undefined ? null : (left + right) / 2;
}
