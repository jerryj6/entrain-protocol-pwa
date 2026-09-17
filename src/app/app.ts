import { AudioEngine, type Mode } from '../audio/engine.js';
import { RATE_DEFAULT, LEVEL_NAMES, clampRate } from '../domain/protocol.js';
import { registerPwa, type UpdateController } from '../pwa/register.js';
import { WakeLockController } from '../pwa/wakeLock.js';
import { renderView } from '../ui/views.js';
import { InstrumentVisual } from '../ui/visual.js';
import { haptic } from '../ui/haptics.js';
import { tracks } from '../audio/catalog.js';

export class EntrainApp {
  private engine = new AudioEngine();
  private wake = new WakeLockController(() => {});
  private updates: UpdateController | null = null;
  private visual!: InstrumentVisual;
  private mode: Mode = 'entrain';
  private rate = RATE_DEFAULT;
  private level = 1;
  private busy = false;
  private session = false;
  private trackId = '';
  private modulated = false;
  constructor(private root: HTMLElement) {}
  private el<T extends HTMLElement>(selector: string): T { return this.root.querySelector<T>(selector)!; }
  async start(): Promise<void> {
    this.root.innerHTML = renderView();
    this.visual = new InstrumentVisual(this.el('.scope'), this.engine);
    this.engine.onState = () => this.sync();
    this.root.addEventListener('click', event => {
      const target = (event.target as Element).closest<HTMLElement>('button');
      if (!target || this.busy) return;
      haptic();
      if (target.id === 'modulation') {
        this.modulated = !this.modulated;
        this.engine.configureMusic(tracks.find(track => track.id === this.trackId)?.url ?? null, this.modulated);
        this.sync(); return;
      }
      if (target.dataset.level !== undefined) {
        this.level = Number(target.dataset.level);
        this.el<HTMLInputElement>('#focus-level').value = String(this.level);
        this.engine.setLevel(this.level);
        this.sync(); return;
      }
      if (target.dataset.tab) {
        void this.switchMode(target.dataset.tab as Mode); return;
      }
      if (target.id === 'end' || (target.id === 'play' && this.mode === 'focus' && this.engine.running)) {
        void this.transition(false); return;
      }
      if (target.id === 'play' || target.id === 'resume') void this.transition(true);
    });
    this.root.addEventListener('input', event => {
      const input = event.target as HTMLInputElement;
      if (input.id === 'focus-source') return;
      const previousRate=this.rate,previousLevel=this.level;
      if (input.id === 'rate-slider') { this.rate = clampRate(Number(input.value)); this.visual.rate = this.rate; }
      if (input.id === 'focus-level') { this.level = Math.round(Number(input.value)); this.engine.setLevel(this.level); }
      if(previousRate!==this.rate || previousLevel!==this.level)haptic();
      this.sync();
    });
    this.root.addEventListener('change', event => {
      const input = event.target as HTMLSelectElement;
      if (input.id !== 'focus-source') return;
      if (this.busy) { input.value = this.trackId; return; }
      void (async () => {
        await this.transition(false);
        this.trackId = input.value;
        this.engine.configureMusic(tracks.find(track => track.id === this.trackId)?.url ?? null, this.modulated);
        this.sync();
      })();
    });
    this.root.addEventListener('keydown', event => {
      const input = event.target as HTMLInputElement;
      if (!input.matches('input[type=range]') || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1;
      input.value = String(input.id === 'focus-level' ? Math.max(0,Math.min(2,this.level+direction)) : clampRate(this.rate+direction*.5));
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    this.root.addEventListener('pointerdown',event=>{
      if((event.target as HTMLElement).matches('input[type=range]'))this.el('.controls').dataset.dragging='true';
    });
    const release=()=>{
      delete this.el('.controls').dataset.dragging;
      this.el<HTMLInputElement>('#focus-level').value=String(this.level);
      this.el<HTMLInputElement>('#rate-slider').value=String(this.rate);
      this.visual.updateControls();
    };
    window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
    window.addEventListener('hashchange', () => {
      if (this.busy || this.session) { history.replaceState(null, '', this.session ? '#/original/session' : this.mode === 'focus' ? '#/focus' : '#/'); return; }
      void this.switchMode(location.hash === '#/focus' ? 'focus' : 'entrain');
    });
    document.addEventListener('visibilitychange', () => {
      this.visual.visible = !document.hidden && !this.session;
      if (document.hidden) void this.engine.suspend().catch(() => {});
      this.sync();
    });
    window.addEventListener('pagehide', () => { void this.engine.suspend(); });
    this.mode = location.hash === '#/focus' ? 'focus' : 'entrain';
    this.sync();
    this.updates = await registerPwa(() => { void this.updates?.applyWhenSafe(this.busy || this.engine.mode !== null); }).catch(() => null);
    await this.updates?.applyWhenSafe(this.busy || this.engine.mode !== null);
  }
  private async switchMode(mode: Mode): Promise<void> {
    if(mode===this.mode)return;
    this.mode=mode;
    history.replaceState(null,'',mode==='focus'?'#/focus':'#/');
    this.sync();
    if(this.engine.mode!==null)await this.transition(false);
  }
  private async transition(start: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.sync();
    this.el('#error').hidden = true;
    // Resume in the user gesture, not after waiting on another engine.
    const unlocked = start ? this.engine.unlock(this.mode === 'focus') : Promise.resolve();
    try {
      await unlocked;
      if (start && this.engine.mode === this.mode) {
        // Existing suspended source: resume without replacing it.
      } else {
        await this.engine.stop();
        if (start) await this.engine.start(this.mode, this.rate, this.level);
      }
      this.session = start && this.mode === 'entrain';
      if (this.session) { void this.wake.request(); history.replaceState(null, '', '#/original/session'); }
      else { await this.wake.release(); history.replaceState(null, '', this.mode === 'focus' ? '#/focus' : '#/'); }
    } catch (error) {
      await this.engine.stop();
      this.session = false;
      const notice = this.el('#error');
      notice.textContent = error instanceof Error ? `Audio unavailable: ${error.message}` : 'Audio unavailable. Tap to retry.';
      notice.hidden = false;
    } finally {
      this.busy = false;
      this.sync();
      await this.updates?.applyWhenSafe(this.engine.mode !== null);
    }
  }
  private sync(): void {
    if (!this.visual) return;
    const focus = this.mode === 'focus';
    const track = tracks.find(track => track.id === this.trackId);
    const frame = this.el('.app-frame');
    frame.dataset.mode = this.mode; frame.dataset.session = String(this.session);
    this.el('#brand-title').textContent = focus ? 'Focus' : 'Entrain';
    this.el('#brand-detail').textContent = focus ? track ? 'music' : 'brown noise' : '/x/ protocol';
    this.el('#music-picker').hidden = !focus;
    this.el<HTMLSelectElement>('#focus-source').disabled = this.busy;
    this.el('#modulation').hidden = !track;
    this.el('#modulation').setAttribute('aria-pressed', String(this.modulated));
    const credit = this.el<HTMLAnchorElement>('#music-credit');
    credit.hidden = !track;
    if (track) { credit.href = track.source; credit.title = `${track.title} by ${track.artist} · ${track.license} · MP3 conversion; optional amplitude modulation`; }
    this.el('#hz').hidden = focus;
    this.el('#hz').innerHTML = `${this.rate.toFixed(1)}<span> Hz</span>`;
    this.el('#rate-controls').hidden = focus; this.el('#focus-controls').hidden = !focus;
    this.el('.instrument').hidden = this.session; this.el('.session').hidden = !this.session;
    this.el('#resume').hidden = !this.session || this.engine.running || this.busy;
    this.el<HTMLInputElement>('#focus-level').setAttribute('aria-valuetext', LEVEL_NAMES[this.level]!);
    this.el<HTMLInputElement>('#focus-level').setAttribute('aria-label', track ? 'Music level' : 'Brown noise level');
    this.el<HTMLInputElement>('#rate-slider').setAttribute('aria-valuetext', `${this.rate} hertz`);
    const play = this.el<HTMLButtonElement>('#play');
    play.classList.toggle('is-playing', focus && this.engine.running);
    play.disabled = this.busy;
    play.setAttribute('aria-label', focus && this.engine.running ? 'Stop Focus' : `${this.engine.mode === this.mode ? 'Resume' : 'Start'} ${focus ? 'Focus' : 'Entrain'}`);
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach(tab => {
      if (tab.dataset.tab === this.mode) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
    this.el('.instrument').setAttribute('aria-label', focus ? 'Focus' : 'Entrain');
    this.root.querySelectorAll<HTMLElement>('[data-level]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.level) === this.level));
    });
    this.visual.mode = this.mode; this.visual.rate = this.rate; this.visual.level = this.level;
    this.visual.updateControls();
    this.visual.visible = !this.session && !document.hidden;
  }
}
