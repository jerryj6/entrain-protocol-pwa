export const TRACE_POINTS = 480;
export const TRACE_DURATION = (TRACE_POINTS - 2) / 60;
const TICK = 1000 / 60;

// One render clock advances the history. Audio delivery can never shift the plot.
export class ScrollingTrace {
  private values = new Float32Array(TRACE_POINTS);
  private cursor = 0;
  private remainder = 0;
  private smooth = 0;
  constructor(seed: () => number) { for (let i = 0; i < TRACE_POINTS; i++) this.append(seed()); }
  private append(value: number): void {
    this.smooth += (value - this.smooth) * .16;
    this.values[this.cursor] = this.smooth;
    this.cursor = (this.cursor + 1) % TRACE_POINTS;
  }
  advance(milliseconds: number, sample: (secondsAgo: number) => number): void {
    this.remainder += Math.min(50, Math.max(0, milliseconds));
    while (this.remainder >= TICK) {
      this.remainder -= TICK;
      this.append(sample(this.remainder / 1000));
    }
  }
  value(index: number): number {
    const a = this.values[(this.cursor + index) % TRACE_POINTS]!;
    const b = this.values[(this.cursor + index + 1) % TRACE_POINTS]!;
    return a + (b - a) * this.remainder / TICK;
  }
}
