export const LEVELS = [0.42, 0.70, 1.0];
export function sawSample(frame, rate, sampleRate) { return 2 * ((frame * rate / sampleRate) % 1) - 1; }
export function brownState() { return { brown: 0, low: 0, sampleRate: 0, pole: 0, alpha: 0 }; }
export function brownSample(state, white, sampleRate) {
  // Preserve the recorded 65/4000/4000/.88 generator controls, not SPL.
  if (state.sampleRate !== sampleRate) {
    state.sampleRate = sampleRate;
    state.pole = Math.pow(1 / (1 + 65 / 4000), 48000 / sampleRate);
    state.alpha = 1 - Math.exp(-2 * Math.PI * 4000 / sampleRate);
  }
  state.brown = state.pole * state.brown + (1 - state.pole) * white;
  state.low += (state.brown - state.low) * state.alpha;
  return Math.max(-1, Math.min(1, state.low * 3.5 * .88));
}
