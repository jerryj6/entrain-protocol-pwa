import { clampOriginalRate } from '../domain/protocol.js';

const DISPLAY_SECONDS = 1;
const EPSILON = 1e-6;

/** Draws the exact one-second ramp/reset window used by the audio sawtooth. */
export function sawtoothPath(rateHz: number, width = 720, low = 148, high = 72): string {
  const cycles = clampOriginalRate(rateHz) * DISPLAY_SECONDS;
  const period = width / cycles;
  let path = `M0 ${low}`;
  for (let cycle = 0; cycle < Math.ceil(cycles); cycle += 1) {
    const start = cycle * period;
    if (start >= width) break;
    const boundary = (cycle + 1) * period;
    const end = Math.min(width, boundary);
    path += ` L${end.toFixed(2)} ${high}`;
    // The audio only resets at a real cycle boundary; do not invent a drop
    // at the right edge when the one-second window ends mid-cycle.
    if (boundary < width - EPSILON) path += ` L${end.toFixed(2)} ${low}`;
  }
  return path;
}
