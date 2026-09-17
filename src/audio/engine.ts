import { LEVELS } from '../../public/audio/signal.js';
export type Mode = 'entrain' | 'focus';
export class AudioEngine {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private loading: Promise<void> | null = null;
  mode: Mode | null = null;
  onSample: (value: number, time: number) => void = () => {};
  onState: () => void = () => {};
  get running(): boolean { return this.mode !== null && this.context?.state === 'running'; }
  get time(): number { return this.context?.currentTime ?? 0; }
  get sampleRate(): number { return this.context?.sampleRate ?? 48000; }
  unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' });
      this.context.onstatechange = () => this.onState();
    }
    return this.context.resume();
  }
  private async prepare(): Promise<void> {
    if (this.node) return;
    if (!this.loading) this.loading = (async () => {
      const context = this.context!;
      await context.audioWorklet.addModule('/audio/instrument-processor.js');
      this.node = new AudioWorkletNode(context, 'instrument', { outputChannelCount: [2] });
      this.gain = context.createGain();
      this.gain.gain.value = 0;
      this.node.connect(this.gain).connect(context.destination);
      this.node.port.onmessage = ({ data }: MessageEvent<{ mean: number; time: number }>) => {
        if (this.mode === 'focus') this.onSample(data.mean, data.time);
      };
    })().catch(error => { this.loading = null; throw error; });
    await this.loading;
  }
  async start(mode: Mode, rate: number, level: number): Promise<void> {
    await this.prepare();
    const context = this.context!, now = context.currentTime;
    this.node!.parameters.get('rate')!.setValueAtTime(rate, now);
    this.node!.parameters.get('mode')!.setValueAtTime(mode === 'entrain' ? 1 : 2, now);
    this.mode = mode;
    this.gain!.gain.cancelScheduledValues(now);
    this.gain!.gain.setValueAtTime(0, now);
    this.gain!.gain.linearRampToValueAtTime(mode === 'entrain' ? .07 : LEVELS[level]!, now + .18);
  }
  setLevel(level: number): void {
    if (this.mode === 'focus' && this.gain && this.context) this.gain.gain.setTargetAtTime(LEVELS[level]!, this.context.currentTime, .035);
  }
  async stop(): Promise<void> {
    if (!this.context || !this.node || !this.gain) return;
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    if (this.context.state === 'running' && this.mode) {
      this.gain.gain.setTargetAtTime(0, now, .025);
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    this.gain.gain.cancelScheduledValues(this.context.currentTime);
    this.gain.gain.setValueAtTime(0, this.context.currentTime);
    this.node.parameters.get('mode')!.setValueAtTime(0, this.context.currentTime);
    this.mode = null;
  }
  async suspend(): Promise<void> { if (this.context?.state === 'running') await this.context.suspend(); }
}
