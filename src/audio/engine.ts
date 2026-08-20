import { clampOriginalRate } from '../domain/protocol.js';
import { renderSawtooth } from './sawtooth.js';

export interface EngineSnapshot {
  readonly state: 'idle' | 'running' | 'suspended';
  readonly rateHz: number;
  readonly sampleRate: number | null;
  readonly implementation: 'audio-worklet' | 'oscillator-fallback' | null;
}

export class ProtocolAudioEngine {
  private context: AudioContext | null = null;
  private source: AudioWorkletNode | OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private rateHz = 17.5;
  private implementation: EngineSnapshot['implementation'] = null;

  async calibrate(rateHz: number, digitalGain = 0.025): Promise<number> {
    const context = await this.ensureContext();
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * 0.35), context.sampleRate);
    buffer.copyToChannel(renderSawtooth({ rateHz, sampleRate: context.sampleRate, durationSeconds: 0.35, gain: digitalGain }), 0);
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = 1;
    source.buffer = buffer;
    source.connect(gain).connect(context.destination);
    source.start();
    return await new Promise<number>((resolve) => {
      source.addEventListener('ended', () => resolve(context.sampleRate), { once: true });
    });
  }

  async start(rateHz: number, digitalGain = 0.07): Promise<EngineSnapshot> {
    if (this.source) await this.stop();
    const context = await this.ensureContext();
    this.rateHz = clampOriginalRate(rateHz);
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(Math.min(0.12, Math.max(0.01, digitalGain)), now + 0.14);
    gain.connect(context.destination);

    let source: AudioWorkletNode | OscillatorNode;
    try {
      await context.audioWorklet.addModule('/audio/sawtooth-processor.js');
      const worklet = new AudioWorkletNode(context, 'direct-sawtooth', { outputChannelCount: [2] });
      const parameter = worklet.parameters.get('rate');
      if (!parameter) throw new Error('AudioWorklet rate parameter missing');
      parameter.setValueAtTime(this.rateHz, now);
      source = worklet;
      this.implementation = 'audio-worklet';
    } catch {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(this.rateHz, now);
      oscillator.start(now);
      source = oscillator;
      this.implementation = 'oscillator-fallback';
    }

    source.connect(gain);
    this.source = source;
    this.gainNode = gain;
    return this.snapshot();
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
    gain.gain.linearRampToValueAtTime(0, now + 0.16);
    await new Promise<void>((resolve) => {
      const constant = context.createConstantSource();
      constant.offset.value = 0;
      constant.connect(context.destination);
      constant.start(now);
      constant.stop(now + 0.18);
      constant.addEventListener('ended', () => resolve(), { once: true });
    });
    source.disconnect();
    if (source instanceof OscillatorNode) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    gain.disconnect();
    this.source = null;
    this.gainNode = null;
    this.implementation = null;
  }

  snapshot(): EngineSnapshot {
    return {
      state: this.context?.state === 'suspended' ? 'suspended' : this.source ? 'running' : 'idle',
      rateHz: this.rateHz,
      sampleRate: this.context?.sampleRate ?? null,
      implementation: this.implementation
    };
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.context) this.context = new AudioContext({ latencyHint: 'interactive' });
    if (this.context.state !== 'running') await this.context.resume();
    return this.context;
  }
}
