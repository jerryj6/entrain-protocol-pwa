import { clampFocusLevel } from '../domain/protocol.js';
import {
  BROWN_NOISE_TUNING,
  createBrownNoiseState,
  focusGainForLevel,
  nextBrownNoiseSample
} from './brown-noise.js';

export interface FocusEngineSnapshot {
  readonly state: 'idle' | 'running' | 'suspended';
  readonly levelDb: number;
  readonly sampleRate: number | null;
  readonly implementation: 'audio-worklet' | 'script-processor' | null;
}

type FocusSource = AudioWorkletNode | ScriptProcessorNode;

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
      source = new AudioWorkletNode(context, 'brown-noise', {
        outputChannelCount: [2],
        parameterData: {
          depth: BROWN_NOISE_TUNING.depthHz,
          lowPassCutoff: BROWN_NOISE_TUNING.lowPassCutoffHz,
          speed: BROWN_NOISE_TUNING.speedHz,
          level: BROWN_NOISE_TUNING.level
        }
      });
      this.implementation = 'audio-worklet';
    } catch {
      const processor = context.createScriptProcessor(1024, 0, 2);
      const state = createBrownNoiseState();
      processor.onaudioprocess = event => {
        const output = event.outputBuffer;
        for (let index = 0; index < output.length; index += 1) {
          const sample = nextBrownNoiseSample(state, Math.random() * 2 - 1, output.sampleRate);
          for (let channelIndex = 0; channelIndex < output.numberOfChannels; channelIndex += 1) {
            output.getChannelData(channelIndex)[index] = sample;
          }
        }
      };
      source = processor;
      this.implementation = 'script-processor';
    }

    source.connect(gain);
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
    if ('onaudioprocess' in source) (source as ScriptProcessorNode).onaudioprocess = null;
    source.disconnect();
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
