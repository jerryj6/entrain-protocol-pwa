export interface BrownNoiseOptions {
  readonly sampleRate: number;
  readonly durationSeconds: number;
  readonly gain?: number;
}

/**
 * Creates a short loopable brown-noise buffer for browsers where the
 * AudioWorklet is unavailable. The output is deliberately bounded and the
 * loop fades at both ends to avoid a click at the seam.
 */
export function renderBrownNoise(options: BrownNoiseOptions): Float32Array<ArrayBuffer> {
  const sampleCount = Math.max(1, Math.round(options.sampleRate * options.durationSeconds));
  const gain = Math.max(0, Math.min(0.25, options.gain ?? 0.08));
  const output = new Float32Array(sampleCount);
  let brown = 0;
  for (let index = 0; index < sampleCount; index += 1) {
    const white = Math.random() * 2 - 1;
    brown = (brown + white * 0.02) / 1.02;
    const fade = Math.min(1, index / (options.sampleRate * 0.04), (sampleCount - index - 1) / (options.sampleRate * 0.04));
    output[index] = Math.max(-1, Math.min(1, brown * 3.5 * gain * Math.max(0, fade)));
  }
  return output;
}

export function focusGainForLevel(levelDb: number): number {
  const clamped = Math.min(65, Math.max(40, levelDb));
  return Math.min(0.12, Math.max(0.012, 0.06 * 10 ** ((clamped - 49) / 40)));
}
