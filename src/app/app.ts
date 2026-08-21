import { ProtocolAudioEngine } from '../audio/engine.js';
import { FocusAudioEngine } from '../audio/focus-engine.js';
import {
  FOCUS_LEVEL_DEFAULT,
  clampFocusLevel,
  ORIGINAL_RATE_DEFAULT,
  clampOriginalRate,
  transitionSession,
  type OriginalSessionRecord,
  type SessionPhase,
  type FocusSessionRecord,
  type TestRunRecord
} from '../domain/protocol.js';
import { buildDailyTimeline } from '../domain/timeline.js';
import { buildOmissionTrials, playOmissionTrial, scoreOmissionRun, type OmissionTrial, type TrialResponse } from '../lab/omission.js';
import { applyPreferences, readPreferences, savePreferences, type UiPreferences } from '../accessibility/preferences.js';
import { deleteAllRecords, getRecordSnapshot, saveRecord } from '../storage/db.js';
import { downloadText, recordsToCsv } from '../storage/export.js';
import { registerPwa, type UpdateController } from '../pwa/register.js';
import { WakeLockController, type WakeLockStatus } from '../pwa/wakeLock.js';
import { currentRoute, navigate } from './routes.js';
import { renderView, type LabViewModel } from '../ui/views.js';
import { mountLiquidFields } from '../ui/liquid-field.js';
import type { HistoryRecord } from '../domain/protocol.js';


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
  private sessionStartedAt: string | null = null;
  private sessionStartedPerformance: number | null = null;
  private sessionInterrupted = false;
  private sessionWasInterrupted = false;
  private completedDurationMs: number | null = null;
  private completedSampleRate: number | null = null;
  private records: HistoryRecord[] = [];
  private preferences: UiPreferences;
  private online = navigator.onLine;
  private wakeStatus: WakeLockStatus = 'idle';
  private lab: LabState = this.emptyLabState();
  private focusActive = false;
  private focusInterrupted = false;
  private focusLevelDb = FOCUS_LEVEL_DEFAULT;
  private focusStartedAt: string | null = null;
  private focusStartedPerformance: number | null = null;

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
    this.root.addEventListener('click', event => void this.onClick(event));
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
    await this.refreshRecords();
    this.updateController = await pwaRegistration;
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
      canStartSession: this.phase === 'ready',
      sessionInterrupted: this.sessionInterrupted,
      calibrationMessage: this.calibrationMessage,
      errorMessage: this.errorMessage,
      completedDurationMs: this.completedDurationMs,
      completedSampleRate: this.completedSampleRate,
      records: this.records,
      timeline: buildDailyTimeline(this.records),
      preferences: this.preferences,
      lab: labView,
      focusActive: this.focusActive,
      focusInterrupted: this.focusInterrupted,
      focusLevelDb: this.focusLevelDb,
      focusStartedAt: this.focusStartedAt
    });
    mountLiquidFields(this.root);
  }

  private async onRouteChange(): Promise<void> {
    if (currentRoute() !== 'lab-omission' && this.lab.active && !this.lab.result) {
      await this.lab.audioContext?.close().catch(error => reportNonFatal('Test Lab audio close failed', error));
      this.lab = this.emptyLabState();
    }
    if (currentRoute() === 'history') await this.refreshRecords();
    this.render();
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true }));
  }

  private async onClick(event: MouseEvent): Promise<void> {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;
    this.errorMessage = null;
    try {
      switch (action) {
        case 'rate-down': this.setRate(this.rateHz - 0.1); break;
        case 'rate-up': this.setRate(this.rateHz + 0.1); break;
        case 'focus-level-down': this.setFocusLevel(this.focusLevelDb - 1); break;
        case 'focus-level-up': this.setFocusLevel(this.focusLevelDb + 1); break;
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
        case 'export-json': this.exportJson(); break;
        case 'export-csv': this.exportCsv(); break;
        case 'delete-history': await this.deleteHistory(); break;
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
    if (input.id === 'rate-slider') this.setRate(Number(input.value));
    if (input.id === 'focus-level') this.setFocusLevel(Number(input.value));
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
  }

  private setFocusLevel(value: number): void {
    this.focusLevelDb = clampFocusLevel(value);
    this.focusEngine.setLevel(this.focusLevelDb);
    const readout = this.root.querySelector('#focus-level-value');
    const slider = this.root.querySelector<HTMLInputElement>('#focus-level');
    if (readout) readout.textContent = `${this.focusLevelDb} dB`;
    if (slider) {
      slider.value = String(this.focusLevelDb);
      slider.setAttribute('aria-valuetext', `${this.focusLevelDb} dB device-level reference`);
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
    if (this.focusActive) throw new Error('Stop Focus before starting ENTRAIN.');
    if (this.phase !== 'ready') throw new Error('Run the quiet preflight check first.');
    this.phase = transitionSession(this.phase, { type: 'START' });
    const snapshot = await this.engine.start(this.rateHz);
    this.phase = transitionSession(this.phase, { type: 'STARTED' });
    this.sessionStartedAt = new Date().toISOString();
    this.sessionStartedPerformance = performance.now();
    this.sessionInterrupted = false;
    this.sessionWasInterrupted = false;
    this.completedSampleRate = snapshot.sampleRate;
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
    const endedAt = new Date().toISOString();
    const durationMs = Math.max(0, performance.now() - (this.sessionStartedPerformance ?? performance.now()));
    this.completedDurationMs = durationMs;
    const sampleRate = this.completedSampleRate ?? this.engine.snapshot().sampleRate ?? 0;
    const record: OriginalSessionRecord = {
      id: crypto.randomUUID(),
      kind: 'original',
      variant: 'op_literal_sawtooth',
      rateHz: this.rateHz,
      startedAt: this.sessionStartedAt ?? endedAt,
      endedAt,
      durationMs,
      audioSampleRate: sampleRate,
      interrupted: this.sessionWasInterrupted
    };
    try {
      await saveRecord(record);
      await this.refreshRecords();
    } catch (error) {
      reportNonFatal('session history save failed', error);
      this.errorMessage = 'Session completed, but local history could not be saved on this device.';
    }
    await this.updateController?.markSessionEnded();
    navigate('/original/complete');
  }

  private async onVisibilityChange(): Promise<void> {
    if (document.visibilityState === 'hidden' && this.phase === 'running') {
      this.phase = transitionSession(this.phase, { type: 'INTERRUPT' });
      this.sessionInterrupted = true;
      this.sessionWasInterrupted = true;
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
    this.focusStartedAt = new Date().toISOString();
    this.focusStartedPerformance = performance.now();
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
    const endedAt = new Date().toISOString();
    const record: FocusSessionRecord = {
      id: crypto.randomUUID(),
      kind: 'focus',
      variant: 'brown_noise',
      levelDb: this.focusLevelDb,
      startedAt: this.focusStartedAt ?? endedAt,
      endedAt,
      durationMs: Math.max(0, performance.now() - (this.focusStartedPerformance ?? performance.now()))
    };
    this.focusActive = false;
    this.focusInterrupted = false;
    this.focusStartedAt = null;
    this.focusStartedPerformance = null;
    try {
      await saveRecord(record);
      await this.refreshRecords();
    } catch (error) {
      reportNonFatal('focus history save failed', error);
      this.errorMessage = 'Focus completed, but local history could not be saved on this device.';
    }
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
      try {
        await saveRecord(result);
      } catch (error) {
        reportNonFatal('Test Lab result save failed', error);
        this.errorMessage = 'Test complete, but the result could not be saved to local history.';
      }
      await this.lab.audioContext?.close().catch(error => reportNonFatal('Test Lab audio close failed', error));
      this.lab.audioContext = null;
      await this.refreshRecords();
    } else {
      this.lab.currentIndex += 1;
    }
    this.render();
  }

  private exportJson(): void {
    downloadText(`entrain-history-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), records: this.records }, null, 2));
  }

  private exportCsv(): void {
    downloadText(`entrain-history-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8', recordsToCsv(this.records));
  }

  private async deleteHistory(): Promise<void> {
    if (!confirm('Delete all ENTRAIN history stored on this device? This cannot be undone.')) return;
    await deleteAllRecords();
    await this.refreshRecords();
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

  private async refreshRecords(): Promise<void> {
    try {
      const snapshot = await getRecordSnapshot();
      this.records = snapshot.records;
      if (snapshot.invalidCount > 0) {
        this.errorMessage = `${snapshot.invalidCount} invalid local record${snapshot.invalidCount === 1 ? ' was' : 's were'} ignored.`;
      }
    } catch (error) {
      reportNonFatal('local history read failed', error);
      this.records = [];
      this.errorMessage = 'Local history storage is unavailable on this device.';
    }
  }

  private emptyLabState(): LabState {
    return { active: false, trials: [], currentIndex: 0, playing: false, awaitingResponse: false, responseOpenedAt: null, responses: [], seed: 0, startedAt: null, audioContext: null, result: null };
  }
}
