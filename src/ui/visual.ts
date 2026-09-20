import { LiquidGlass } from '@ybouane/liquidglass';
import { brownSample, brownState } from '../../public/audio/signal.js';
import { sawtoothPath } from './sawtooth-path.js';
import type { AudioEngine, Mode } from '../audio/engine.js';
import { LiquidSlider } from './liquid-slider.js';
import { ScrollingTrace, TRACE_POINTS, TRACE_DURATION } from './scrolling-trace.js';
import { musicPreviews } from '../audio/music-previews.js';

export class InstrumentVisual {
  mode: Mode = 'entrain';
  rate = 17.5;
  level = .65;
  visible = true;
  private displayGain = .65;
  private glass: LiquidGlass | null = null;
  private navGlass: LiquidGlass | null = null;
  private navBackground: HTMLCanvasElement;
  private background: HTMLCanvasElement;
  private noise: HTMLCanvasElement;
  private path: SVGPathElement;
  private slider: LiquidSlider;
  private previewState = brownState();
  private musicPreview = musicPreviews.chills!;
  private musicCursor = 0;
  private previewTrack = '';
  private traces: { focus: ScrollingTrace; music: ScrollingTrace };
  private samples: { value: number; time: number }[] = [];
  private lastFrame = 0;
  private backgroundDirty = true;
  private backgroundDark = false;
  private displayTime = 0;
  private previousMode: Mode = 'entrain';
  private dark = matchMedia('(prefers-color-scheme: dark)');
  constructor(private root: HTMLElement, private engine: AudioEngine) {
    this.background = root.querySelector('.glass-background')!;
    this.noise = root.querySelector('#noise-trace')!;
    this.path = root.querySelector('#saw-path')!;
    const shell = root.parentElement!.querySelector<HTMLElement>('.slider-shell')!;
    this.slider = new LiquidSlider(shell.querySelector('canvas')!, shell);
    this.traces = { focus: new ScrollingTrace(() => this.preview()), music: new ScrollingTrace(() => this.previewMusic()) };
    const nav = root.closest('.app-frame')!.querySelector<HTMLElement>('.nav-material')!;
    this.navBackground = nav.querySelector('canvas')!;
    this.navBackground.width = 960; this.navBackground.height = 156;
    void LiquidGlass.init({ root: nav, glassElements: [nav.querySelector<HTMLElement>('.tab-selection')!], defaults: {
      blurAmount: .15, refraction: .3, chromAberration: .008, cornerRadius: 24, zRadius: 10, shadowOpacity: 0, shadowSpread: 0, fresnel: .35
    }}).then(glass => { this.navGlass = glass; glass.markChanged(this.navBackground); }).catch(() => {});
    engine.onSample = (value, time) => {
      if (!Number.isFinite(value)) return;
      this.samples.push({ value, time });
      // Only history outside the interpolation window is discarded, never visible plot points.
      while (this.samples.length > 180) this.samples.shift();
    };
    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
    void LiquidGlass.init({ root: root.querySelector<HTMLElement>('.glass-root')!, glassElements: [root.querySelector<HTMLElement>('.glass-plane')!], defaults: {
      blurAmount: .2, refraction: .3, chromAberration: .008, cornerRadius: 28, zRadius: 12, shadowOpacity: 0, shadowSpread: 0, fresnel: .35
    }}).then(glass => { this.glass = glass; glass.markChanged(this.background); }).catch(() => {});
    requestAnimationFrame(this.draw);
  }
  private preview(): number {
    let sum = 0;
    for (let i = 0; i < 800; i++) sum += brownSample(this.previewState, Math.random() * 2 - 1, 48000);
    return sum / 800;
  }
  private sampleAt(time: number): number {
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const a = this.samples[i]!;
      if (a.time > time) continue;
      const b = this.samples[i + 1];
      if (!b) return a.value;
      const ratio = Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time || 1)));
      return a.value + (b.value - a.value) * ratio;
    }
    return this.samples[0]?.value ?? 0;
  }
  private previewMusic(): number {
    return this.musicPreview[this.musicCursor++ % this.musicPreview.length]!;
  }
  private resize(): void {
    const ratio = Math.min(devicePixelRatio, 3), rect = this.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    for (const canvas of [this.background, this.noise]) {
      canvas.width = Math.round(rect.width * ratio); canvas.height = Math.round(rect.height * ratio);
    }
    this.backgroundDirty = true; this.updateControls();
  }
  updateControls(): void {
    const parent = this.root.parentElement!, shell = parent.querySelector<HTMLElement>('.slider-shell')!;
    this.slider.update(parent.querySelector<HTMLInputElement>('#instrument-slider')!, shell.dataset.dragging === 'true');
    const track = this.engine.track?.id;
    if (track && track !== this.previewTrack) {
      const firstTrack = !this.previewTrack;
      this.previewTrack = track; this.musicPreview = musicPreviews[track]!; this.musicCursor = 0;
      this.samples.length = 0;
      // Seed the first view only; play/pause and track changes retain visible history.
      if (firstTrack) this.traces.music = new ScrollingTrace(() => this.previewMusic());
    }
    if (this.previousMode !== this.mode) {
      this.previousMode = this.mode; this.samples.length = 0; this.backgroundDirty = true;
    }
  }
  private draw = (time: number): void => {
    requestAnimationFrame(this.draw);
    const gap = time - this.lastFrame;
    if (!this.visible) { this.lastFrame = time; return; }
    if (gap < 8) return;
    const dt = gap > 150 ? 1000 / 60 : gap;
    this.lastFrame = time; this.displayTime += dt / 1000;
    const accent = this.mode === 'entrain' ? (this.dark.matches ? [ .706,.804,.471 ] : [ .40,.486,.224 ]) :
      this.mode === 'focus' ? (this.dark.matches ? [ .714,.608,.816 ] : [ .541,.420,.635 ]) : (this.dark.matches ? [ .58,.76,.86 ] : [ .28,.49,.61 ]);
    this.slider.draw(Math.min(gap, 100), accent);
    this.displayGain += (this.level - this.displayGain) * (1 - Math.exp(-dt / 120));
    if (this.backgroundDirty || this.backgroundDark !== this.dark.matches) {
      this.backgroundDirty = false; this.backgroundDark = this.dark.matches;
      const ctx = this.background.getContext('2d')!, w = this.background.width, h = this.background.height;
      const bg = this.dark.matches ? '#141714' : '#eceeea';
      ctx.fillStyle = bg; ctx.fillRect(0,0,w,h);
      const gradient = ctx.createLinearGradient(0,0,w,h);
      gradient.addColorStop(0, bg);
      gradient.addColorStop(.65, this.mode === 'entrain' ? (this.dark.matches ? '#354225' : '#dfe6cf') : this.mode === 'focus' ? (this.dark.matches ? '#342b3d' : '#e5deeb') : (this.dark.matches ? '#253640' : '#dce6ea'));
      gradient.addColorStop(1, bg);
      ctx.fillStyle = gradient; ctx.fillRect(0,0,w,h); this.glass?.markChanged(this.background);
      this.navBackground.getContext('2d')!.drawImage(this.background,0,0,this.navBackground.width,this.navBackground.height);
      this.navGlass?.markChanged(this.navBackground);
    }
    if (this.mode === 'entrain') {
      this.path.setAttribute('d', sawtoothPath(this.rate, this.displayTime * this.rate / TRACE_DURATION));
      return;
    }
    const trace = this.traces[this.mode];
    const playing = this.engine.mode === this.mode && this.engine.running;
    trace.advance(dt, secondsAgo => {
      if (playing && this.samples.length) return this.sampleAt(this.engine.time - .12 - secondsAgo);
      return this.mode === 'focus' ? this.preview() : this.previewMusic();
    });
    const ctx = this.noise.getContext('2d')!, w = this.noise.width, h = this.noise.height;
    ctx.clearRect(0,0,w,h); ctx.strokeStyle = 'rgb(' + accent.map(c => Math.round(c * 255)).join(',') + ')';
    ctx.lineWidth = 1.5 * Math.min(devicePixelRatio, 3); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    const gain = this.displayGain ** 1.35 * (this.mode === 'focus' ? 20 : 3);
    for (let i = 0; i < TRACE_POINTS - 1; i++) {
      const x = i * w / (TRACE_POINTS - 2), y = h * .5 - Math.tanh(trace.value(i) * gain) * h * .43;
      if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    if (this.mode === 'music') {
      // Mirror the measured RMS envelope, as an audio waveform overview does.
      for (let i = TRACE_POINTS - 2; i >= 0; i--) {
        ctx.lineTo(i * w / (TRACE_POINTS - 2), h * .5 + Math.tanh(trace.value(i) * gain) * h * .43);
      }
      ctx.closePath(); ctx.fillStyle = ctx.strokeStyle; ctx.globalAlpha = .1; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.stroke();
  };
}
