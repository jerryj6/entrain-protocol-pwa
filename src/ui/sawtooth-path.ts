/** One second of signal. Vertical height is an arbitrary display scale, not SPL. */
export function sawtoothPath(rate: number, phase = 0, width = 720, low = 133, high = 87): string {
  phase = ((phase % 1) + 1) % 1;
  const y = (value: number): number => low + (high - low) * value;
  let path = `M0 ${y(phase).toFixed(3)}`, x = 0, remaining = 1 - phase;
  while (x < width - .00001) {
    const end = Math.min(width, x + remaining * width / rate);
    const endPhase = (x === 0 ? phase : 0) + (end - x) * rate / width;
    path += ` L${end.toFixed(3)} ${y(endPhase).toFixed(3)}`;
    if (end < width - .00001) path += ` L${end.toFixed(3)} ${low}`;
    x = end; remaining = 1;
  }
  return path;
}
