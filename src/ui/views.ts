import type { HistoryRecord, TestRunRecord } from '../domain/protocol.js';
import { FOCUS_LEVEL_PRESETS } from '../domain/protocol.js';
import type { Route } from '../app/routes.js';
import type { WakeLockStatus } from '../pwa/wakeLock.js';
import type { UiPreferences } from '../accessibility/preferences.js';

export interface ViewModel {
  readonly route: Route;
  readonly rateHz: number;
  readonly online: boolean;
  readonly updateAvailable: boolean;
  readonly wakeLock: WakeLockStatus;
  readonly canStartSession: boolean;
  readonly sessionInterrupted: boolean;
  readonly calibrationMessage: string | null;
  readonly errorMessage: string | null;
  readonly completedDurationMs: number | null;
  readonly completedSampleRate: number | null;
  readonly records: readonly HistoryRecord[];
  readonly timeline: readonly unknown[];
  readonly preferences: UiPreferences;
  readonly lab: LabViewModel;
  readonly focusActive: boolean;
  readonly focusInterrupted: boolean;
  readonly focusLevelDb: number;
  readonly focusLevelPreset?: number;
  readonly focusStartedAt: string | null;
}

function esc(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  return value.replace(/[&<>"']/g, character => entities[character] ?? character);
}

function diagnostics(model: ViewModel): string {
  return `${model.errorMessage ? `<p role="status">${esc(model.errorMessage)}</p>` : ''}${model.calibrationMessage ? `<p role="status">${esc(model.calibrationMessage)}</p>` : ''}`;
}

export interface LabViewModel {
  readonly active: boolean;
  readonly trialIndex: number;
  readonly trialCount: number;
  readonly playing: boolean;
  readonly awaitingResponse: boolean;
  readonly result: TestRunRecord | null;
}

function isAudioRoute(route: Route): boolean {
  return route === 'home'
    || route === 'original-setup'
    || route === 'original-preflight'
    || route === 'original-session'
    || route === 'original-complete';
}

function nav(model: ViewModel): string {
  const entrainActive = isAudioRoute(model.route);
  const focusActive = model.route === 'focus';
  return `<nav class="audio-tabs" aria-label="Primary">
    <a class="audio-tab${entrainActive ? ' is-active' : ''}" href="#/"${entrainActive ? ' aria-current="page"' : ''} data-testid="tab-entrain"><span>ENTRAIN</span><small>/x/ protocol</small></a>
    <a class="audio-tab${focusActive ? ' is-active' : ''}" href="#/focus"${focusActive ? ' aria-current="page"' : ''} data-testid="tab-focus"><span>FOCUS</span><small>brown noise</small></a>
  </nav>`;
}

function shell(model: ViewModel, content: string, options: { noNav?: boolean } = {}): string {
  const updateAction = model.updateAvailable
    ? '<button class="visually-hidden" type="button" data-action="apply-update" aria-label="Apply update">Apply update</button>'
    : '';
  return `<div class="app-frame${model.focusActive ? ' has-live-focus' : ''}">
    <header class="topbar">
      <a class="brand" href="#/" aria-label="ENTRAIN home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>ENTRAIN</span></a>
    </header>
    <main id="main" class="main-stage" tabindex="-1">${content}</main>
    <div class="visually-hidden" aria-live="polite">${diagnostics(model)}</div>
    ${updateAction}
    ${options.noNav ? '' : nav(model)}
  </div>`;
}

export function renderView(model: ViewModel): string {
  switch (model.route) {
    case 'focus': return renderFocus(model);
    case 'original-session': return renderSession(model);
    case 'home':
    case 'original-setup':
    case 'original-preflight':
    case 'original-complete':
    case 'history':
    case 'research':
    case 'settings':
    case 'lab':
    case 'lab-omission':
    default: return renderHome(model);
  }
}

function sawtoothPath(rateHz: number, width = 720, low = 166, high = 54): string {
  const cycles = Math.round(rateHz / 0.5) * 0.5;
  const period = width / cycles;
  let path = `M0 ${low}`;
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const end = Math.min(width, (cycle + 1) * period);
    path += ` L${end.toFixed(2)} ${high} L${end.toFixed(2)} ${low}`;
  }
  return path;
}

function renderHome(model: ViewModel): string {
  const trace = sawtoothPath(model.rateHz);
  const content = `<section class="instrument-home route-enter" aria-labelledby="home-title" data-testid="entrain-tab">
    <div class="instrument-heading"><h1 id="home-title">Entrain</h1><p>/x/ protocol</p></div>
    <div class="glass-instrument entrain-instrument">
      <div class="liquid-stage entrain-stage" aria-hidden="true">
        <canvas class="liquid-canvas" data-liquid-canvas data-liquid-tone="entrain"></canvas>
        <div class="glass-plane"></div>
        <svg class="trace-plot" viewBox="0 0 720 220" preserveAspectRatio="none">
          <path class="trace-line trace-line-soft" data-sawtooth-path="soft" d="${trace}" />
          <path class="trace-line" data-sawtooth-path="actual" d="${trace}" />
        </svg>
      </div>
      <div class="rate-readout" aria-live="polite"><strong id="rate-value">${model.rateHz.toFixed(1)}</strong><span>Hz</span></div>
      <fieldset class="instrument-control-fieldset"><legend class="visually-hidden">ENTRAIN rate</legend><input id="rate-slider" class="precision-slider" type="range" min="15" max="20" step="0.5" value="${model.rateHz.toFixed(1)}" aria-label="ENTRAIN rate" aria-valuetext="${model.rateHz.toFixed(1)} hertz" /></fieldset>
      <div class="slider-labels" aria-hidden="true"><span>15</span><span>17.5</span><span>20</span></div>
      <div class="instrument-actions"><button class="primary-button" type="button" data-action="start-session" data-testid="start-entrain">Start</button></div>
    </div>
  </section>`;
  return shell(model, content);
}

function focusPresetLabel(index: number): string {
  return FOCUS_LEVEL_PRESETS[Math.min(FOCUS_LEVEL_PRESETS.length - 1, Math.max(0, Math.round(index)))]?.label ?? 'Medium';
}

function renderFocus(model: ViewModel): string {
  const interrupted = model.focusActive && model.focusInterrupted;
  const control = !model.focusActive
    ? '<button class="primary-button focus-start" type="button" data-action="start-focus" data-testid="focus-start">Start</button>'
    : interrupted
      ? '<button class="primary-button focus-start" type="button" data-action="resume-focus" data-testid="focus-resume">Resume</button>'
      : '<button class="stop-button focus-stop" type="button" data-action="stop-focus" data-testid="focus-stop" aria-label="Stop Focus">×</button>';
  const labels = FOCUS_LEVEL_PRESETS.map(preset => `<span>${preset.label}</span>`).join('');
  const content = `<section class="instrument-home focus-home route-enter" aria-labelledby="focus-title" data-testid="focus-tab">
    <div class="instrument-heading"><h1 id="focus-title">Focus</h1><p>/x/ brown noise</p></div>
    <div class="glass-instrument focus-instrument">
      <div class="liquid-stage focus-stage" aria-hidden="true">
        <canvas class="liquid-canvas" data-liquid-canvas data-liquid-tone="focus"></canvas>
        <canvas class="noise-trace" data-noise-trace></canvas>
        <div class="glass-plane"></div>
        <div class="focus-cloud cloud-a"></div><div class="focus-cloud cloud-b"></div><div class="focus-cloud cloud-c"></div>
      </div>
      <fieldset class="instrument-control-fieldset"><legend class="visually-hidden">Brown noise level</legend><input id="focus-level" class="precision-slider focus-slider" type="range" min="0" max="2" step="1" value="${model.focusLevelPreset ?? 1}" aria-label="Brown noise level" aria-valuetext="${focusPresetLabel(model.focusLevelPreset ?? 1)}" /></fieldset>
      <div class="focus-level-labels" aria-hidden="true">${labels}</div>
      <div class="instrument-actions">${control}</div>
    </div>
  </section>`;
  return shell(model, content);
}

function renderSession(model: ViewModel): string {
  // The point itself will not change.
  const content = `<section class="session-field" aria-labelledby="session-title" data-testid="session-field">
    <div class="anchor-stage"><h1 id="session-title" class="visually-hidden">ENTRAIN active session</h1><div class="anchor-point" data-testid="anchor-point" role="img" aria-label="Stationary visual point"></div></div>
    <div class="session-controls">${model.sessionInterrupted ? '<button class="primary-button resume-button" type="button" data-action="resume-session" aria-label="Resume ENTRAIN">Resume</button>' : '<button class="stop-button" type="button" data-action="stop-session" data-testid="stop-session" aria-label="End ENTRAIN">×</button>'}</div>
  </section>`;
  return `<div class="session-frame">${content}</div>`;
}
