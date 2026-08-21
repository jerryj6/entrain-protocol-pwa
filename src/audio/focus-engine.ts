import { clampFocusLevel } from '../domain/protocol.js';
import { focusGainForLevel, renderBrownNoise } from './brown-noise.js';

export interface FocusEngineSnapshot {
  readonly state: 'idle' | 'running' | 'suspended';
  readonly levelDb: number;
  readonly sampleRate: number | null;
  readonly implementation: 'audio-worklet' | 'buffer-loop' | null;
}

type FocusSource = AudioWorkletNode | AudioBufferSourceNode;

export class FocusAudioEngine {
  private context: AudioContext | null = null;
  private source: FocusSource | null = null;
  private gainNode: GainNode | null = null;
  private levelDb = 49;
  private implementation: FocusEngineSnapshot['implementation'] = null;

  async start(levelDb: number): Promise<FocusEngineSnapshot> {
    if (this.source) await this.stop();
    const context = await this.ensureContext();
    this.levelDb = clampFocusLevel(levelDb);
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(focusGainForLevel(this.levelDb), now + 0.2);
    gain.connect(context.destination);

    let source: FocusSource;
    try {
      await context.audioWorklet.addModule('/audio/brown-noise-processor.js');
      source = new AudioWorkletNode(context, 'brown-noise', { outputChannelCount: [2] });
      this.implementation = 'audio-worklet';
    } catch {
      const buffer = context.createBuffer(2, Math.round(context.sampleRate * 8), context.sampleRate);
      const mono = renderBrownNoise({ sampleRate: context.sampleRate, durationSeconds: 8, gain: 1 });
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) buffer.copyToChannel(mono, channel);
      const loop = context.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      source = loop;
      this.implementation = 'buffer-loop';
    }

    source.connect(gain);
    if (this.implementation === 'buffer-loop') (source as AudioBufferSourceNode).start(now);
    this.source = source;
    this.gainNode = gain;
    return this.snapshot();
  }

  setLevel(levelDb: number): void {
    this.levelDb = clampFocusLevel(levelDb);
    if (!this.context || !this.gainNode) return;
    const now = this.context.currentTime;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.linearRampToValueAtTime(focusGainForLevel(this.levelDb), now + 0.08);
  }

  async suspend(): Promise<void> {
    if (this.context?.state === 'running') await this.context.suspend();
  }

  async resume(): Promise<void> {
    if (this.context?.state !== 'running') await this.context?.resume();
  }

  async stop(): Promise<void> {
    const context = this.context;
    const source = this.source;
    const gain = this.gainNode;
    if (!context || !source || !gain) return;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.18);
    await new Promise<void>(resolve => window.setTimeout(resolve, 190));
    source.disconnect();
    if (this.implementation === 'buffer-loop') {
      try { (source as AudioBufferSourceNode).stop(); } catch { /* already stopped */ }
    }
    gain.disconnect();
    this.source = null;
    this.gainNode = null;
    this.implementation = null;
  }

  snapshot(): FocusEngineSnapshot {
    return {
      state: this.context?.state === 'suspended' ? 'suspended' : this.source ? 'running' : 'idle',
      levelDb: this.levelDb,
      sampleRate: this.context?.sampleRate ?? null,
      implementation: this.implementation
    };
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.context) this.context = new AudioContext({ latencyHint: 'playback' });
    if (this.context.state !== 'running') await this.context.resume();
    return this.context;
  }
}
