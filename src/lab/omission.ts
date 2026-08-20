import { clampOriginalRate } from '../domain/protocol.js';
import { renderSawtooth } from '../audio/sawtooth.js';
import { median, shuffledBooleanSchedule, signalDetectionMetrics } from './statistics.js';
import type { TestRunRecord } from '../domain/protocol.js';

export interface OmissionTrial {
  readonly index: number;
  readonly hasOmission: boolean;
  readonly omissionCycle: number | null;
}

export interface TrialResponse {
  readonly trial: OmissionTrial;
  readonly responseOmission: boolean;
  readonly latencyMs: number;
}

export function buildOmissionTrials(count: number, seed: number): OmissionTrial[] {
  return shuffledBooleanSchedule(count, 0.5, seed).map((hasOmission, index) => ({
    index,
    hasOmission,
    omissionCycle: hasOmission ? 18 + (index % 5) : null
  }));
}

export async function playOmissionTrial(context: AudioContext, rateHz: number, trial: OmissionTrial): Promise<number> {
  if (context.state !== 'running') await context.resume();
  const rate = clampOriginalRate(rateHz);
  const durationSeconds = 1.7;
  const samples = renderSawtooth({
    rateHz: rate,
    sampleRate: context.sampleRate,
    durationSeconds,
    gain: 0.055,
    ...(trial.omissionCycle === null ? {} : { omissionCycle: trial.omissionCycle })
  });
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  const gain = context.createGain();
  gain.gain.value = 1;
  source.buffer = buffer;
  source.connect(gain).connect(context.destination);
  const started = performance.now();
  source.start();
  await new Promise<void>(resolve => source.addEventListener('ended', () => resolve(), { once: true }));
  gain.disconnect();
  return started;
}

export function scoreOmissionRun(
  responses: readonly TrialResponse[],
  rateHz: number,
  seed: number,
  startedAt: string,
  endedAt: string,
  qualityFlags: readonly string[] = []
): TestRunRecord {
  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctRejections = 0;
  for (const response of responses) {
    if (response.trial.hasOmission && response.responseOmission) hits += 1;
    else if (response.trial.hasOmission) misses += 1;
    else if (response.responseOmission) falseAlarms += 1;
    else correctRejections += 1;
  }
  const metrics = signalDetectionMetrics({ hits, misses, falseAlarms, correctRejections });
  return {
    id: crypto.randomUUID(),
    kind: 'test-lab',
    paradigm: 'omission-detection',
    rateHz: clampOriginalRate(rateHz),
    startedAt,
    endedAt,
    seed,
    trials: responses.length,
    hits,
    misses,
    falseAlarms,
    correctRejections,
    dPrime: metrics.dPrime,
    criterion: metrics.criterion,
    medianLatencyMs: median(responses.map(response => response.latencyMs)),
    qualityFlags
  };
}
