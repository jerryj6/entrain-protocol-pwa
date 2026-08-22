import { ProtocolAudioEngine } from '../audio/engine.js';
import { FocusAudioEngine } from '../audio/focus-engine.js';
import {
  FOCUS_LEVEL_DEFAULT,
  FOCUS_LEVEL_PRESETS,
  clampFocusLevel,
  ORIGINAL_RATE_DEFAULT,
  ORIGINAL_RATE_STEP,
  clampOriginalRate,
  transitionSession,
  type SessionPhase,
  type TestRunRecord
} from '../domain/protocol.js';
import { buildOmissionTrials, playOmissionTrial, scoreOmissionRun, type OmissionTrial, type TrialResponse } from '../lab/omission.js';
import { applyPreferences, readPreferences, savePreferences, type UiPreferences } from '../accessibility/preferences.js';
import { registerPwa, type UpdateController } from '../pwa/register.js';
import { WakeLockController, type WakeLockStatus } from '../pwa/wakeLock.js';
import { currentRoute, navigate } from './routes.js';
import { renderView, type LabViewModel } from '../ui/views.js';
import { mountLiquidFields } from '../ui/liquid-field.js';
import { mountNoiseTraces } from '../ui/noise-trace.js';
import { mountLiquidGlass } from '../ui/liquid-glass.js';
import { haptic } from '../ui/haptics.js';
import { sawtoothPath } from '../ui/sawtooth-path.js';


function reportNonFatal(context: string, error: unknown): void {
  console.warn(`[ENTRAIN] ${context}`, error);
}

interface LabState {
  active: boolean;
  trials: OmissionTrial[];
  currentIndex: number;
  playing: boolean;
  awaitingResponse: boolean;
  responseOpenedAt: number | null;
  responses: TrialResponse[];
  seed: number;
  startedAt: string | null;
  audioContext: AudioContext | null;
  result: TestRunRecord | null;
}

export class EntrainApp {
  private readonly root: HTMLElement;
  private readonly engine = new ProtocolAudioEngine();
  private readonly focusEngine = new FocusAudioEngine();
  private readonly wakeLock: WakeLockController;
  private updateController: UpdateController | null = null;
  private updateAvailable = false;
  private rateHz = ORIGINAL_RATE_DEFAULT;
  private phase: SessionPhase = 'idle';
  private calibrationMessage: string | null = null;
  private errorMessage: string | null = null;
  private sessionInterrupted = false;
  private preferences: UiPreferences;
  private online = navigator.onLine;
  private wakeStatus: WakeLockStatus = 'idle';
  private lab: LabState = this.emptyLabState();
  private focusActive = false;
  private focusInterrupted = false;
  private focusLevelDb = FOCUS_LEVEL_DEFAULT;
  private focusLevelPreset = 1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.preferences = readPreferences();
    applyPreferences(this.preferences);
    this.wakeLock = new WakeLockController(status => {
      this.wakeStatus = status;
      if (currentRoute() === 'original-session') this.render();
    });
  }

  async start(): Promise<void> {
    window.addEventListener('hashchange', () => this.onRouteChange());
    window.addEventListener('online', () => {
      this.online = true;
      this.render();
    });
    window.addEventListener('offline', () => {
      this.online = false;
      this.render();
    });
    document.addEventListener('visibilitychange', () => void this.onVisibilityChange());
    this.root.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.audio-tab')) haptic(5);
      void this.onClick(event);
    });
    this.root.addEventListener('input', event => this.onInput(event));
    this.root.addEventListener('change', event => this.onChange(event));
    if (!location.hash) location.hash = '/';
    this.render();
    const pwaRegistration = registerPwa(() => {
      this.updateAvailable = true;
      this.render();
    }).catch(error => {
      reportNonFatal('service worker registration failed', error);
      return null;
    });
    this.updateController = await pwaRegistration;
    // Apply a waiting deployment immediately while no audio session is active.
    // During a session, the controller defers activation until the session ends.
    await this.updateController?.applyWhenSafe(false);
    this.render();
  }

  private render(): void {
    const labView: LabViewModel = {
      active: this.lab.active,
      trialIndex: this.lab.currentIndex,
      trialCount: this.lab.trials.length || 20,
      playing: this.lab.playing,
      awaitingResponse: this.lab.awaitingResponse,
      result: this.lab.result
    };
    this.root.innerHTML = renderView({
      route: currentRoute(),
      rateHz: this.rateHz,
      online: this.online,
      updateAvailable: this.updateAvailable,
      wakeLock: this.wakeStatus,
      canStartSession: this.phase === 'idle' || this.phase === 'completed' || this.phase === 'aborted',
      sessionInterrupted: this.sessionInterrupted,
      calibrationMessage: this.calibrationMessage,
      errorMessage: this.errorMessage,
      completedDurationMs: null,
      completedSampleRate: null,
      records: [],
      timeline: [],
      preferences: this.preferences,
      lab: labView,
      focusActive: this.focusActive,
      focusInterrupted: this.focusInterrupted,
      focusLevelDb: this.focusLevelDb,
      focusLevelPreset: this.focusLevelPreset,
      focusStartedAt: null
    });
    mountLiquidFields(this.root);
    mountNoiseTraces(this.root);
    mountLiquidGlass(this.root);
  }

  private async onRouteChange(): Promise<void> {
    if (currentRoute() !== 'lab-omission' && this.lab.active && !this.lab.result) {
      await this.lab.audioContext?.close().catch(error => reportNonFatal('Test Lab audio close failed', error));
      this.lab = this.emptyLabState();
    }
    this.render();
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true }));
  }

  private async onClick(event: MouseEvent): Promise<void> {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;
    this.errorMessage = null;
    if (action !== 'apply-update' && action !== 'lab-play-trial') haptic(action?.startsWith('stop-') ? 12 : 8);
    try {
      switch (action) {
        case 'rate-down': this.setRate(this.rateHz - ORIGINAL_RATE_STEP); break;
        case 'rate-up': this.setRate(this.rateHz + ORIGINAL_RATE_STEP); break;
        case 'open-preflight': this.openPreflight(); break;
        case 'calibrate': await this.calibrate(); break;
        case 'start-session': await this.startSession(); break;
        case 'stop-session': await this.stopSession(); break;
        case 'resume-session': await this.resumeSession(); break;
        case 'start-focus': await this.startFocus(); break;
        case 'stop-focus': await this.stopFocus(); break;
        case 'resume-focus': await this.resumeFocus(); break;
        case 'lab-begin': this.beginLab(); break;
        case 'lab-play-trial': await this.playLabTrial(); break;
        case 'lab-response-yes': await this.respondLab(true); break;
        case 'lab-response-no': await this.respondLab(false); break;
        case 'lab-reset': this.lab = this.emptyLabState(); this.render(); break;
        case 'apply-update': await this.applyUpdate(); break;
        default: return;
      }
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Unexpected error';
      this.render();
    }
  }

  private onInput(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.id === 'rate-slider') {
      this.setRate(Number(input.value));
      haptic(4);
    }
    if (input.id === 'focus-level') {
      this.setFocusLevel(Number(input.value));
      haptic(4);
    }
  }

  private onChange(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    this.errorMessage = null;
    if (input.name === 'appearance') {
      const appearance = input.value === 'dark' || input.value === 'light' ? input.value : 'system';
      this.preferences = { ...this.preferences, appearance };
    } else if (input.dataset.setting === 'highContrast') {
      this.preferences = { ...this.preferences, highContrast: input.checked };
    } else if (input.dataset.setting === 'reducedTransparency') {
      this.preferences = { ...this.preferences, reducedTransparency: input.checked };
    } else {
      return;
    }
    try {
      savePreferences(this.preferences);
    } catch (error) {
      reportNonFatal('preference persistence failed', error);
      this.errorMessage = 'This appearance change is active for now, but could not be saved on this device.';
    }
    this.render();
  }

  private setRate(value: number): void {
    this.rateHz = clampOriginalRate(value);
    const readout = this.root.querySelector('#rate-value');
    const slider = this.root.querySelector<HTMLInputElement>('#rate-slider');
    if (readout) readout.textContent = this.rateHz.toFixed(1);
    if (slider) {
      slider.value = this.rateHz.toFixed(1);
      slider.setAttribute('aria-valuetext', `${this.rateHz.toFixed(1)} hertz`);
    }
    this.root.querySelectorAll<SVGPathElement>('[data-sawtooth-path]').forEach(path => {
      path.setAttribute('d', sawtoothPath(this.rateHz));
    });
  }

  private setFocusLevel(value: number): void {
    this.focusLevelPreset = Math.min(FOCUS_LEVEL_PRESETS.length - 1, Math.max(0, Math.round(value)));
    this.focusLevelDb = clampFocusLevel(FOCUS_LEVEL_PRESETS[this.focusLevelPreset]?.levelDb ?? FOCUS_LEVEL_DEFAULT);
    this.focusEngine.setLevel(this.focusLevelDb);
    const slider = this.root.querySelector<HTMLInputElement>('#focus-level');
    if (slider) {
      slider.value = String(this.focusLevelPreset);
      slider.setAttribute('aria-valuetext', FOCUS_LEVEL_PRESETS[this.focusLevelPreset]?.label ?? 'Medium');
    }
  }

  private openPreflight(): void {
    if (this.phase !== 'idle' && this.phase !== 'completed' && this.phase !== 'aborted') this.phase = 'idle';
    if (this.phase === 'completed' || this.phase === 'aborted') this.phase = transitionSession(this.phase, { type: 'RESET' });
    this.phase = transitionSession(this.phase, { type: 'OPEN_PREFLIGHT' });
    this.calibrationMessage = null;
    navigate('/original/preflight');
  }

  private async calibrate(): Promise<void> {
    if (this.phase !== 'preflight') throw new Error('Calibration is only available from preflight.');
    this.phase = transitionSession(this.phase, { type: 'BEGIN_CALIBRATION' });
    this.render();
    const sampleRate = await this.engine.calibrate(this.rateHz);
    this.phase = transitionSession(this.phase, { type: 'CALIBRATION_DONE' });
    this.calibrationMessage = `AudioContext reports ${Math.round(sampleRate).toLocaleString()} Hz sample rate.`;
    this.render();
  }

  private async startSession(): Promise<void> {
    if (this.focusActive) await this.stopFocus();
    if (this.phase === 'completed' || this.phase === 'aborted') this.phase = transitionSession(this.phase, { type: 'RESET' });
    if (this.phase !== 'idle') throw new Error('ENTRAIN is already active.');
    this.phase = transitionSession(this.phase, { type: 'DIRECT_START' });
    try {
      await this.engine.start(this.rateHz);
    } catch (error) {
      this.phase = 'idle';
      throw error;
    }
    this.phase = transitionSession(this.phase, { type: 'STARTED' });
    this.sessionInterrupted = false;
    void this.wakeLock.request();
    await this.updateController?.applyWhenSafe(true);
    navigate('/original/session');
  }

  private async stopSession(): Promise<void> {
    if (this.phase !== 'running' && this.phase !== 'interrupted') throw new Error('No active session to stop.');
    this.phase = transitionSession(this.phase, { type: 'STOP' });
    await this.engine.stop();
    await this.wakeLock.release();
    this.phase = transitionSession(this.phase, { type: 'STOPPED' });
    this.phase = transitionSession(this.phase, { type: 'RESET' });
    this.sessionInterrupted = false;
    await this.updateController?.markSessionEnded();
    navigate('/');
  }

  private async onVisibilityChange(): Promise<void> {
    if (document.visibilityState === 'hidden' && this.phase === 'running') {
      this.phase = transitionSession(this.phase, { type: 'INTERRUPT' });
      this.sessionInterrupted = true;
      this.render();
      await this.engine.suspend().catch(error => reportNonFatal('audio suspension failed during interruption', error));
    }
    if (document.visibilityState === 'hidden' && this.focusActive) {
      this.focusInterrupted = true;
      this.render();
      await this.focusEngine.suspend().catch(error => reportNonFatal('focus audio suspension failed during interruption', error));
    }
    if (document.visibilityState === 'visible' && this.phase === 'interrupted' && currentRoute() === 'original-session') this.render();
    if (document.visibilityState === 'visible' && this.focusActive) this.render();
  }

  private async resumeSession(): Promise<void> {
    if (this.phase !== 'interrupted') return;
    this.phase = transitionSession(this.phase, { type: 'RESUME' });
    await this.engine.resume();
    this.phase = transitionSession(this.phase, { type: 'RESUMED' });
    this.sessionInterrupted = false;
    void this.wakeLock.request();
    this.render();
  }

  private async startFocus(): Promise<void> {
    if (this.phase === 'running' || this.phase === 'interrupted') throw new Error('Stop ENTRAIN before starting Focus.');
    const snapshot = await this.focusEngine.start(this.focusLevelDb);
    this.focusActive = true;
    this.focusInterrupted = false;
    this.errorMessage = snapshot.implementation ? null : 'Focus audio could not start on this device.';
    this.render();
  }

  private async resumeFocus(): Promise<void> {
    if (!this.focusActive || !this.focusInterrupted) return;
    await this.focusEngine.resume();
    this.focusInterrupted = false;
    this.render();
  }

  private async stopFocus(): Promise<void> {
    if (!this.focusActive) return;
    await this.focusEngine.stop();
    this.focusActive = false;
    this.focusInterrupted = false;
    this.render();
  }

  private beginLab(): void {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now();
    this.lab = {
      active: true,
      trials: buildOmissionTrials(20, seed),
      currentIndex: 0,
      playing: false,
      awaitingResponse: false,
      responseOpenedAt: null,
      responses: [],
      seed,
      startedAt: new Date().toISOString(),
      audioContext: null,
      result: null
    };
    this.render();
  }

  private async playLabTrial(): Promise<void> {
    if (!this.lab.active || this.lab.playing || this.lab.awaitingResponse) return;
    const trial = this.lab.trials[this.lab.currentIndex];
    if (!trial) return;
    this.lab.playing = true;
    this.render();
    const context = this.lab.audioContext ?? new AudioContext({ latencyHint: 'interactive' });
    this.lab.audioContext = context;
    await playOmissionTrial(context, this.rateHz, trial);
    this.lab.playing = false;
    this.lab.awaitingResponse = true;
    this.lab.responseOpenedAt = performance.now();
    this.render();
  }

  private async respondLab(responseOmission: boolean): Promise<void> {
    if (!this.lab.awaitingResponse) return;
    const trial = this.lab.trials[this.lab.currentIndex];
    if (!trial) return;
    const latencyMs = Math.max(0, performance.now() - (this.lab.responseOpenedAt ?? performance.now()));
    this.lab.responses.push({ trial, responseOmission, latencyMs });
    this.lab.awaitingResponse = false;
    this.lab.responseOpenedAt = null;
    if (this.lab.responses.length >= this.lab.trials.length) {
      const endedAt = new Date().toISOString();
      const result = scoreOmissionRun(this.lab.responses, this.rateHz, this.lab.seed, this.lab.startedAt ?? endedAt, endedAt);
      this.lab.result = result;
      await this.lab.audioContext?.close().catch(error => reportNonFatal('Test Lab audio close failed', error));
      this.lab.audioContext = null;
    } else {
      this.lab.currentIndex += 1;
    }
    this.render();
  }

  private async applyUpdate(): Promise<void> {
    if (!this.updateController) {
      this.updateAvailable = false;
      this.render();
      return;
    }
    const activeSession = this.phase === 'running' || this.phase === 'interrupted';
    const result = await this.updateController.applyWhenSafe(activeSession);
    if (result === 'none') {
      this.updateAvailable = false;
      this.render();
    }
  }

  private emptyLabState(): LabState {
    return { active: false, trials: [], currentIndex: 0, playing: false, awaitingResponse: false, responseOpenedAt: null, responses: [], seed: 0, startedAt: null, audioContext: null, result: null };
  }
}
