import { clampOriginalRate } from '../domain/protocol.js';

export type PcmSamples = Float32Array<ArrayBuffer>;

export interface RenderOptions {
  readonly rateHz: number;
  readonly sampleRate: number;
  readonly durationSeconds: number;
  readonly gain?: number;
  readonly omissionCycle?: number;
}

export function sawtoothSample(rateHz: number, sampleRate: number, sampleIndex: number): number {
  const phase = ((sampleIndex * rateHz) / sampleRate) % 1;
  return 2 * phase - 1;
}

export function renderSawtooth(options: RenderOptions): PcmSamples {
  const rateHz = clampOriginalRate(options.rateHz);
  const gain = Math.max(0, Math.min(0.25, options.gain ?? 0.08));
  const sampleCount = Math.max(1, Math.round(options.sampleRate * options.durationSeconds));
  const output = new Float32Array(sampleCount);
  const cycleSamples = options.sampleRate / rateHz;
  const omissionCycle = options.omissionCycle;
  for (let i = 0; i < sampleCount; i += 1) {
    const cycle = Math.floor(i / cycleSamples);
    const omitted = omissionCycle !== undefined && cycle === omissionCycle;
    output[i] = omitted ? 0 : gain * sawtoothSample(rateHz, options.sampleRate, i);
  }
  return output;
}

export function estimateRateFromDiscontinuities(samples: Float32Array, sampleRate: number): number {
  const edges: number[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const previous = samples[i - 1];
    const current = samples[i];
    if (previous !== undefined && current !== undefined && current < previous - 0.05) edges.push(i);
  }
  if (edges.length < 2) return 0;
  const first = edges[0];
  const last = edges[edges.length - 1];
  if (first === undefined || last === undefined || last <= first) return 0;
  return ((edges.length - 1) * sampleRate) / (last - first);
}
