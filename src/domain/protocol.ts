export const ORIGINAL_RATE_MIN = 15;
export const ORIGINAL_RATE_MAX = 20;
export const ORIGINAL_RATE_DEFAULT = 17.5;
export const ORIGINAL_RATE_STEP = 0.5;
export const ORIGINAL_VARIANT = 'op_literal_sawtooth' as const;
export const FOCUS_LEVEL_MIN = 40;
export const FOCUS_LEVEL_MAX = 65;
export const FOCUS_LEVEL_DEFAULT = 49;
export const FOCUS_LEVEL_STEP = 1;
export const FOCUS_LEVEL_PRESETS = [
  { label: 'Quiet', levelDb: 46 },
  { label: 'Medium', levelDb: 49 },
  { label: 'Loud', levelDb: 52 }
] as const;
export const FOCUS_VARIANT = 'brown_noise' as const;

export type OriginalVariant = typeof ORIGINAL_VARIANT;
export type FocusVariant = typeof FOCUS_VARIANT;
export type SessionPhase =
  | 'idle'
  | 'preflight'
  | 'calibrating'
  | 'ready'
  | 'starting'
  | 'running'
  | 'interrupted'
  | 'resuming'
  | 'stopping'
  | 'completed'
  | 'aborted';

export type SessionEvent =
  | { type: 'OPEN_PREFLIGHT' }
  | { type: 'BEGIN_CALIBRATION' }
  | { type: 'CALIBRATION_DONE' }
  | { type: 'START' }
  | { type: 'DIRECT_START' }
  | { type: 'STARTED' }
  | { type: 'INTERRUPT' }
  | { type: 'RESUME' }
  | { type: 'RESUMED' }
  | { type: 'STOP' }
  | { type: 'STOPPED' }
  | { type: 'ABORT' }
  | { type: 'RESET' };

const transitions: Readonly<Record<SessionPhase, Readonly<Partial<Record<SessionEvent['type'], SessionPhase>>>>> = {
  idle: { OPEN_PREFLIGHT: 'preflight', DIRECT_START: 'starting' },
  preflight: { BEGIN_CALIBRATION: 'calibrating', ABORT: 'aborted' },
  calibrating: { CALIBRATION_DONE: 'ready', ABORT: 'aborted' },
  ready: { START: 'starting', ABORT: 'aborted' },
  starting: { STARTED: 'running', ABORT: 'aborted' },
  running: { INTERRUPT: 'interrupted', STOP: 'stopping', ABORT: 'aborted' },
  interrupted: { RESUME: 'resuming', STOP: 'stopping', ABORT: 'aborted' },
  resuming: { RESUMED: 'running', ABORT: 'aborted' },
  stopping: { STOPPED: 'completed' },
  completed: { RESET: 'idle' },
  aborted: { RESET: 'idle' }
};

export function transitionSession(phase: SessionPhase, event: SessionEvent): SessionPhase {
  const next = transitions[phase][event.type];
  if (!next) throw new Error(`Invalid Original session transition: ${phase} + ${event.type}`);
  return next;
}

export function clampOriginalRate(value: number): number {
  if (!Number.isFinite(value)) return ORIGINAL_RATE_DEFAULT;
  const clamped = Math.min(ORIGINAL_RATE_MAX, Math.max(ORIGINAL_RATE_MIN, value));
  return Math.round(clamped / ORIGINAL_RATE_STEP) * ORIGINAL_RATE_STEP;
}

export function isOriginalRate(value: number): boolean {
  return Number.isFinite(value)
    && value >= ORIGINAL_RATE_MIN
    && value <= ORIGINAL_RATE_MAX
    && Math.abs(value / ORIGINAL_RATE_STEP - Math.round(value / ORIGINAL_RATE_STEP)) < 1e-9;
}

export function clampFocusLevel(value: number): number {
  if (!Number.isFinite(value)) return FOCUS_LEVEL_DEFAULT;
  return Math.min(FOCUS_LEVEL_MAX, Math.max(FOCUS_LEVEL_MIN, Math.round(value)));
}

export function isFocusLevel(value: number): boolean {
  return Number.isFinite(value) && value >= FOCUS_LEVEL_MIN && value <= FOCUS_LEVEL_MAX;
}

export interface OriginalSessionRecord {
  readonly id: string;
  readonly kind: 'original';
  readonly variant: OriginalVariant;
  readonly rateHz: number;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly durationMs: number;
  readonly audioSampleRate: number;
  readonly interrupted: boolean;
}

export interface FocusSessionRecord {
  readonly id: string;
  readonly kind: 'focus';
  readonly variant: FocusVariant;
  readonly levelDb: number;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly durationMs: number;
}

export interface TestRunRecord {
  readonly id: string;
  readonly kind: 'test-lab';
  readonly paradigm: 'omission-detection';
  readonly rateHz: number;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly seed: number;
  readonly trials: number;
  readonly hits: number;
  readonly misses: number;
  readonly falseAlarms: number;
  readonly correctRejections: number;
  readonly dPrime: number;
  readonly criterion: number;
  readonly medianLatencyMs: number | null;
  readonly qualityFlags: readonly string[];
}

export type SessionRecord = OriginalSessionRecord | FocusSessionRecord;
export type HistoryRecord = SessionRecord | TestRunRecord;


function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}

export function isHistoryRecord(value: unknown): value is HistoryRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.length === 0) return false;
  if (!isIsoDate(record.startedAt) || !isIsoDate(record.endedAt)) return false;

  if (record.kind === 'original') {
    return typeof record.rateHz === 'number'
      && isOriginalRate(record.rateHz)
      && record.variant === ORIGINAL_VARIANT
      && isFiniteNonNegative(record.durationMs)
      && isFiniteNonNegative(record.audioSampleRate)
      && typeof record.interrupted === 'boolean';
  }

  if (record.kind === 'focus') {
    return record.variant === FOCUS_VARIANT
      && typeof record.levelDb === 'number'
      && isFocusLevel(record.levelDb)
      && isFiniteNonNegative(record.durationMs);
  }

  if (record.kind === 'test-lab') {
    if (typeof record.rateHz !== 'number' || !isOriginalRate(record.rateHz)) return false;
    const countFields = ['trials', 'hits', 'misses', 'falseAlarms', 'correctRejections'] as const;
    if (record.paradigm !== 'omission-detection' || !Number.isInteger(record.seed)) return false;
    if (!countFields.every(field => Number.isInteger(record[field]) && Number(record[field]) >= 0)) return false;
    if (typeof record.dPrime !== 'number' || !Number.isFinite(record.dPrime)) return false;
    if (typeof record.criterion !== 'number' || !Number.isFinite(record.criterion)) return false;
    if (record.medianLatencyMs !== null && !isFiniteNonNegative(record.medianLatencyMs)) return false;
    if (!Array.isArray(record.qualityFlags) || !record.qualityFlags.every(flag => typeof flag === 'string')) return false;
    return Number(record.hits) + Number(record.misses) + Number(record.falseAlarms) + Number(record.correctRejections) === Number(record.trials);
  }

  return false;
}
