import { tracks } from './catalog.js';
import { ShuffleBag } from './shuffle.js';
import { modulationImpulse } from '../../public/audio/modulation.js';
import { musicLevels } from './music-levels.js';

export type Mode = 'entrain' | 'focus' | 'music';
type PlaybackNavigator = Navigator & { audioSession?: { type: string } };
export const volumeGain = (value: number): number => Math.max(0, Math.min(1, value)) ** 1.35;

export class AudioEngine {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private loading: Promise<void> | null = null;
  private music = new Audio();
  private source: MediaElementAudioSourceNode | null = null;
  private shuffle = new ShuffleBag(tracks);
  private operation = 0;
  private volume = .65;
  private rate = 17.5;
  private modulated = false;
  private active = false;
  private cancelLoad: (() => void) | null = null;
  private musicDelay = 0;
  mode: Mode | null = null;
  track: (typeof tracks)[number] | null = null;
  pending = false;
  onSample: (value: number, time: number) => void = () => {};
  onState: () => void = () => {};
  onError: (message: string) => void = () => {};
  get running(): boolean { return this.active && this.context?.state === 'running' && (this.mode !== 'music' || !this.music.paused); }
  get time(): number { return this.context?.currentTime ?? 0; }
  get sampleRate(): number { return this.context?.sampleRate ?? 48000; }

  constructor() {
    this.music.preload = 'metadata';
    this.music.loop = false;
    this.music.setAttribute('playsinline', '');
    this.music.addEventListener('ended', () => { if (this.mode === 'music' && this.active) void this.nextTrack(); });
    this.music.addEventListener('timeupdate', () => this.updatePosition());
    this.music.addEventListener('pause', () => { this.updateMediaState(); this.onState(); });
    this.music.addEventListener('playing', () => { this.updateMediaState(); this.onState(); });
    this.music.addEventListener('playing', () => this.alignMusicPhase());
    this.music.addEventListener('seeked', () => this.alignMusicPhase());
    this.music.addEventListener('error', () => {
      if (this.mode === 'music' && this.active) { this.stop(); this.onError('Music was interrupted. Check your connection and try again.'); }
    });
  }

  private unlock(): Promise<void> {
    // Use the documented playback category: no microphone or silent-audio workaround.
    try { const session = (navigator as PlaybackNavigator).audioSession; if (session) session.type = 'playback'; } catch {}
    if (!this.context) {
      const context = this.context = new AudioContext({ latencyHint: 'playback' });
      context.onstatechange = () => { this.updateMediaState(); this.onState(); };
      this.source = context.createMediaElementSource(this.music);
    }
    return this.context.resume();
  }

  private async prepare(): Promise<void> {
    if (this.node) return;
    if (!this.loading) this.loading = (async () => {
      const context = this.context!;
      await context.audioWorklet.addModule('/audio/instrument-processor.js');
      const node = this.node = new AudioWorkletNode(context, 'instrument', { numberOfInputs: 2, outputChannelCount: [2] });
      const impulse = modulationImpulse(context.sampleRate);
      const buffer = context.createBuffer(1, impulse.length, context.sampleRate);
      buffer.copyToChannel(impulse, 0);
      const band = context.createConvolver(); band.normalize = false; band.buffer = buffer;
      this.musicDelay = (impulse.length - 1) / (2 * context.sampleRate);
      const dry = context.createDelay(); dry.delayTime.value = this.musicDelay;
      // Equal FIR/dry delay keeps the split phase-aligned. Only the middle band
      // is modulated; the unmodified remainder is reconstructed by addition.
      this.source!.connect(dry).connect(node, 0, 0);
      this.source!.connect(band).connect(node, 0, 1);
      this.gain = context.createGain();
      this.gain.gain.value = 0;
      node.connect(this.gain).connect(context.destination);
      node.port.onmessage = ({ data }: MessageEvent<{ mean: number; time: number }>) => {
        if (this.active && this.mode !== 'entrain') this.onSample(data.mean, data.time);
      };
    })().catch(error => { this.loading = null; throw error; });
    await this.loading;
  }

  async start(mode: Mode, rate: number, volume: number): Promise<void> {
    const operation = ++this.operation;
    this.cancelLoad?.();
    if (this.mode !== mode) { this.music.pause(); this.active = false; this.silence(); }
    this.mode = mode; this.rate = rate; this.volume = volume; this.pending = true;
    try {
      const unlocked = this.unlock();
      let media: Promise<void> = Promise.resolve();
      if (mode === 'music') {
        if (!this.track) this.selectNext();
        media = this.playMusic();
      }
      this.onState();
      await Promise.all([unlocked.then(() => this.prepare()), media]);
      if (operation !== this.operation) return;
      const now = this.context!.currentTime;
      this.node!.parameters.get('rate')!.setValueAtTime(this.rate, now);
      this.node!.parameters.get('mode')!.setValueAtTime(mode === 'entrain' ? 1 : mode === 'focus' ? 2 : 3, now);
      this.configureModulation(); this.alignMusicPhase();
      this.active = true; this.pending = false;
      this.setVolume(this.volume);
      this.updateMetadata(); this.updateMediaState(); this.onState();
    } catch (error) {
      if (operation !== this.operation) return;
      this.stop();
      this.onError(error instanceof Error ? error.message : 'Audio could not start. Try again.');
    }
  }

  private playMusic(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => { finish(); reject(new Error('Music could not load. Check your connection and try again.')); }, 15000);
      const finish = (): void => { clearTimeout(timer); if (this.cancelLoad === cancel) this.cancelLoad = null; };
      const cancel = (): void => { finish(); reject(new DOMException('Playback cancelled', 'AbortError')); };
      this.cancelLoad = cancel;
      this.music.play().then(() => { finish(); resolve(); }, error => { finish(); reject(error); });
    });
  }

  private selectNext(): void {
    this.track = this.shuffle.next();
    this.music.src = this.track.url;
    this.configureModulation();
    this.updateMetadata(); this.onState();
  }

  cueMusic(): void {
    if (!this.track) this.selectNext();
  }

  async nextTrack(): Promise<void> {
    if (this.mode === null) { this.selectNext(); return; }
    if (this.mode !== 'music') return;
    const play = this.active || this.pending;
    ++this.operation; this.cancelLoad?.(); this.music.pause(); this.silence();
    this.active = false; this.pending = false;
    this.selectNext();
    if (play) await this.start('music', this.rate, this.volume);
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.gain || !this.context || !this.active) return;
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(this.mode === 'entrain' ? .07 : volumeGain(this.volume), now, .045);
  }

  setModulation(enabled: boolean): void {
    this.modulated = enabled;
    this.configureModulation();
  }

  private configureModulation(): void {
    if (!this.node || !this.context) return;
    const profile = musicLevels[this.track?.id ?? ''];
    const values = { am: Number(this.modulated), amDepth: profile?.depth ?? .22,
      amGain: profile?.rmsGain ?? 1, headroom: profile?.headroom ?? 1 };
    for (const [key, value] of Object.entries(values)) this.node.parameters.get(key)!.setValueAtTime(value, this.context.currentTime);
  }

  private alignMusicPhase(): void {
    if (!this.node || !this.context || this.mode !== 'music') return;
    // Tie phase to media position, not UI animation time. Only the prepared
    // 120 BPM tracks have a measured musical grid; other tempos stay unchanged.
    const origin = this.context.currentTime - this.music.currentTime + this.musicDelay + (this.track?.grid?.beatOffset ?? 0);
    this.node.parameters.get('amOrigin')!.setValueAtTime(origin, this.context.currentTime);
  }

  private silence(): void {
    if (!this.context || !this.gain) return;
    this.gain.gain.cancelScheduledValues(this.context.currentTime);
    this.gain.gain.setTargetAtTime(0, this.context.currentTime, .015);
  }

  pause(): void {
    const operation = ++this.operation;
    this.cancelLoad?.(); this.music.pause(); this.active = false; this.pending = false; this.silence();
    // Retain source position and brown-noise state, suspending only after the fade.
    window.setTimeout(() => { if (operation === this.operation) void this.context?.suspend(); }, 110);
    this.updateMediaState(); this.onState();
  }

  stop(): void {
    this.pause(); this.mode = null;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.setPositionState?.();
    }
    this.onState();
  }

  private updateMetadata(): void {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined' || !this.mode) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: this.mode === 'music' ? this.track?.title ?? 'Music' : this.mode === 'focus' ? 'Brown noise' : 'Entrain · ' + this.rate + ' Hz',
      artist: this.mode === 'music' ? this.track?.artist ?? '' : '',
      album: 'Entrain', artwork: [{ src: '/icons/liquid-glass-512.png', sizes: '512x512', type: 'image/png' }],
    });
    this.updatePosition();
  }

  private updateMediaState(): void {
    if ('mediaSession' in navigator && this.mode) navigator.mediaSession.playbackState = this.running ? 'playing' : 'paused';
  }

  private updatePosition(): void {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (this.mode === 'music' && Number.isFinite(this.music.duration) && this.music.duration > 0) {
      navigator.mediaSession.setPositionState({ duration: this.music.duration, playbackRate: 1, position: Math.min(this.music.duration, this.music.currentTime) });
    } else navigator.mediaSession.setPositionState();
  }
}
