import { AudioEngine, type Mode } from '../audio/engine.js';
import { RATE_DEFAULT, clampRate } from '../domain/protocol.js';
import { registerPwa, type UpdateController } from '../pwa/register.js';
import { WakeLockController } from '../pwa/wakeLock.js';
import { renderView } from '../ui/views.js';
import { InstrumentVisual } from '../ui/visual.js';
import { haptic } from '../ui/haptics.js';

const routeMode = (): Mode => location.hash === '#/music' ? 'music' : location.hash === '#/focus' ? 'focus' : 'entrain';
export class EntrainApp {
  private engine = new AudioEngine();
  private wake = new WakeLockController(() => {});
  private updates: UpdateController | null = null;
  private visual!: InstrumentVisual;
  private mode: Mode = routeMode();
  private rate = RATE_DEFAULT;
  private volumes = { focus: .65, music: .65 };
  private session = false;
  private modulated = false;
  constructor(private root: HTMLElement) {}
  private el<T extends HTMLElement>(selector: string): T { return this.root.querySelector<T>(selector)!; }
  private get volume(): number { return this.mode === 'entrain' ? .65 : this.volumes[this.mode]; }
  async start(): Promise<void> {
    this.root.innerHTML = renderView();
    if (this.mode === 'music') this.engine.cueMusic();
    this.visual = new InstrumentVisual(this.el('.scope'), this.engine);
    this.engine.onState = () => this.sync();
    this.engine.onError = message => {
      this.session = false; void this.wake.release();
      const error = this.el('#error'); error.textContent = message; error.hidden = false;
      this.sync();
    };
    this.root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLElement>('button');
      if (!button) return;
      haptic();
      if (button.dataset.tab) { this.switchMode(button.dataset.tab as Mode); return; }
      if (button.dataset.volume && this.mode !== 'entrain') {
        this.volumes[this.mode] = Number(button.dataset.volume);
        this.el<HTMLInputElement>('#instrument-slider').value = String(this.volume);
        this.engine.setVolume(this.volume); this.sync(); return;
      }
      if (button.id === 'modulation') {
        this.modulated = !this.modulated; this.engine.setModulation(this.modulated); this.sync(); return;
      }
      if (button.id === 'next-track') { void this.engine.nextTrack(); return; }
      if (button.id === 'end') { this.end(); return; }
      if (button.id === 'play' && (this.engine.running || this.engine.pending)) { this.engine.pause(); return; }
      if (button.id === 'play' || button.id === 'resume') void this.play();
    });
    const input = this.el<HTMLInputElement>('#instrument-slider');
    input.addEventListener('input', () => {
      if (this.mode === 'entrain') {
        const rate = clampRate(Number(input.value)); if (rate !== this.rate) haptic(); this.rate = rate;
      } else {
        this.volumes[this.mode] = Number(input.value); this.engine.setVolume(this.volume);
      }
      this.sync();
    });
    input.addEventListener('pointerdown', () => { this.el('.slider-shell').dataset.dragging = 'true'; haptic(); this.visual.updateControls(); });
    const release = (): void => {
      delete this.el('.slider-shell').dataset.dragging;
      if (this.mode === 'entrain') input.value = String(this.rate);
      this.visual.updateControls();
    };
    window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
    input.addEventListener('keydown', event => {
      if (this.mode !== 'entrain' || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      input.value = String(clampRate(this.rate + (event.key === 'ArrowRight' || event.key === 'ArrowUp' ? .5 : -.5)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    window.addEventListener('hashchange', () => this.switchMode(routeMode()));
    document.addEventListener('visibilitychange', () => {
      // Audio is intentionally independent of document visibility.
      this.visual.visible = !document.hidden && !this.session;
      if (!document.hidden && this.session && this.engine.running) void this.wake.request();
    });
    this.configureSlider();
    this.installMediaControls();
    this.sync();
    this.updates = await registerPwa(() => { void this.updates?.applyWhenSafe(this.engine.running || this.engine.pending); }).catch(() => null);
    await this.updates?.applyWhenSafe(this.engine.running || this.engine.pending);
  }
  private configureSlider(): void {
    const input = this.el<HTMLInputElement>('#instrument-slider'), entrain = this.mode === 'entrain';
    input.min = entrain ? '15' : '0'; input.max = entrain ? '20' : '1'; input.step = entrain ? '.01' : '.001';
    input.value = String(entrain ? this.rate : this.volume);
    input.setAttribute('aria-label', entrain ? 'Frequency' : this.mode === 'focus' ? 'Brown noise volume' : 'Music volume');
  }
  private switchMode(mode: Mode): void {
    if (mode === this.mode && !this.session) return;
    this.engine.stop(); this.session = false; void this.wake.release();
    this.mode = mode; this.configureSlider();
    if (mode === 'music') this.engine.cueMusic();
    this.el('#error').hidden = true;
    history.replaceState(null, '', mode === 'entrain' ? '#/' : '#/' + mode);
    this.sync();
  }
  private async play(): Promise<void> {
    this.el('#error').hidden = true;
    const mode = this.mode;
    await this.engine.start(mode, this.rate, this.volume);
    if (this.mode !== mode || this.engine.mode !== mode || !this.engine.running) return;
    this.session = mode === 'entrain';
    if (this.session) { void this.wake.request(); history.replaceState(null, '', '#/original/session'); }
    this.sync();
  }
  private end(): void {
    this.engine.stop(); this.session = false; void this.wake.release();
    history.replaceState(null, '', this.mode === 'entrain' ? '#/' : '#/' + this.mode); this.sync();
    void this.updates?.applyWhenSafe(false);
  }
  private installMediaControls(): void {
    if (!('mediaSession' in navigator)) return;
    const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler): void => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    };
    bind('play', () => { void this.play(); });
    bind('pause', () => this.engine.pause());
    bind('stop', () => this.end());
    bind('nexttrack', () => { if (this.mode === 'music') void this.engine.nextTrack(); });
  }
  private sync(): void {
    if (!this.visual) return;
    const entrain = this.mode === 'entrain', music = this.mode === 'music';
    const name = entrain ? 'Entrain' : music ? 'Music' : 'Focus';
    const frame = this.el('.app-frame'); frame.dataset.mode = this.mode; frame.dataset.session = String(this.session);
    this.el('#brand-title').textContent = name;
    this.el('#brand-detail').textContent = entrain ? '/x/ protocol' : music ? 'relax' : 'brown noise';
    this.el('#hz').hidden = !entrain; this.el('#hz').innerHTML = this.rate.toFixed(1) + '<span> Hz</span>';
    this.el('#rate-ticks').hidden = !entrain; this.el('#volume-ticks').hidden = entrain;
    this.el('.music-detail').hidden = !music;
    this.el('#track-title').textContent = this.engine.track?.title ?? '';
    this.el('#track-title').title = this.engine.track?.title ?? '';
    this.el('#track-artist').textContent = this.engine.track?.artist ?? '';
    this.el('#modulation').setAttribute('aria-pressed', String(this.modulated));
    this.el<HTMLButtonElement>('#next-track').disabled = !this.engine.track;
    this.el('.instrument').hidden = this.session; this.el('.session').hidden = !this.session;
    this.el('#resume').hidden = !this.session || this.engine.running || this.engine.pending;
    this.el<HTMLInputElement>('#instrument-slider').setAttribute('aria-valuetext', entrain ? this.rate + ' hertz' : Math.round(this.volume * 100) + '%');
    const play = this.el<HTMLButtonElement>('#play');
    play.classList.toggle('is-playing', this.engine.running || this.engine.pending);
    play.classList.toggle('is-loading', this.engine.pending);
    play.setAttribute('aria-busy', String(this.engine.pending));
    play.setAttribute('aria-label', this.engine.pending ? 'Cancel loading' : this.engine.running ? 'Pause ' + name : 'Start ' + name);
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach(tab => {
      if (tab.dataset.tab === this.mode) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
    this.el('.instrument').setAttribute('aria-label', name);
    this.visual.mode = this.mode; this.visual.rate = this.rate; this.visual.level = this.volume;
    this.visual.updateControls(); this.visual.visible = !this.session && !document.hidden;
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.setActionHandler('nexttrack', music ? () => { void this.engine.nextTrack(); } : null); } catch {}
    }
  }
}
