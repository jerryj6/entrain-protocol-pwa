export interface BrownNoiseOptions {
  readonly sampleRate: number;
  readonly durationSeconds: number;
  readonly gain?: number;
}

export const BROWN_NOISE_TUNING = {
  depthHz: 65,
  lowPassCutoffHz: 4_000,
  speedHz: 4_000,
  level: 0.88
} as const;

export interface BrownNoiseState {
  brown: number;
  lowPass: number;
}

export function createBrownNoiseState(): BrownNoiseState {
  return { brown: 0, lowPass: 0 };
}

export function nextBrownNoiseSample(
  state: BrownNoiseState,
  white: number,
  sampleRate: number,
  level: number = BROWN_NOISE_TUNING.level
): number {
  const depthRatio = BROWN_NOISE_TUNING.depthHz / BROWN_NOISE_TUNING.speedHz;
  const cutoffHz = Math.min(BROWN_NOISE_TUNING.lowPassCutoffHz, Math.max(1, sampleRate * 0.45));
  const cutoffAlpha = 1 - Math.exp((-2 * Math.PI * cutoffHz) / Math.max(1, sampleRate));
  state.brown = (state.brown + white * depthRatio) / (1 + depthRatio);
  state.lowPass += (state.brown - state.lowPass) * cutoffAlpha;
  const boundedLevel = Math.max(0, Math.min(1, level));
  return Math.max(-1, Math.min(1, state.lowPass * 3.5 * boundedLevel));
}

/** Creates a bounded brown-noise sample sequence for numerical tests and previews. */
export function renderBrownNoise(options: BrownNoiseOptions): Float32Array<ArrayBuffer> {
  const sampleCount = Math.max(1, Math.round(options.sampleRate * options.durationSeconds));
  const gain = Math.max(0, Math.min(1, options.gain ?? BROWN_NOISE_TUNING.level));
  const output = new Float32Array(sampleCount);
  const state = createBrownNoiseState();
  for (let index = 0; index < sampleCount; index += 1) {
    const white = Math.random() * 2 - 1;
    const fade = Math.min(1, index / (options.sampleRate * 0.04), (sampleCount - index - 1) / (options.sampleRate * 0.04));
    output[index] = nextBrownNoiseSample(state, white, options.sampleRate, gain) * Math.max(0, fade);
  }
  return output;
}

export function focusGainForLevel(levelDb: number): number {
  const clamped = Math.min(65, Math.max(40, levelDb));
  const normalized = Math.min(1, Math.max(0, (clamped - 46) / 6));
  return 0.42 + normalized * 0.28;
}
