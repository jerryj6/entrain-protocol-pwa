import type { HistoryRecord, TestRunRecord } from '../domain/protocol.js';
import type { Route } from '../app/routes.js';
import type { WakeLockStatus } from '../pwa/wakeLock.js';
import type { UiPreferences } from '../accessibility/preferences.js';
import type { DailyTimeline, TimelineEntry } from '../domain/timeline.js';
import { icon } from './icons.js';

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
  readonly timeline: readonly DailyTimeline[];
  readonly preferences: UiPreferences;
  readonly lab: LabViewModel;
  readonly focusActive: boolean;
  readonly focusInterrupted: boolean;
  readonly focusLevelDb: number;
  readonly focusStartedAt: string | null;
}

export interface LabViewModel {
  readonly active: boolean;
  readonly trialIndex: number;
  readonly trialCount: number;
  readonly playing: boolean;
  readonly awaitingResponse: boolean;
  readonly result: TestRunRecord | null;
}

function esc(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  if (totalMinutes < 1) return '<1m';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function isAudioRoute(route: Route): boolean {
  return route === 'home' || route === 'original-setup' || route === 'original-preflight' || route === 'original-session' || route === 'original-complete';
}

function statusRail(model: ViewModel): string {
  const connectivity = model.online
    ? '<span class="status-chip"><span class="status-dot" aria-hidden="true"></span>On device</span>'
    : `<span class="status-chip">${icon('offline')}Offline · ready</span>`;
  const update = model.updateAvailable ? '<button class="status-chip status-chip-action" type="button" data-action="apply-update" aria-label="Reload to apply app update">Update</button>' : '';
  const active = model.focusActive ? '<a class="status-chip active-status" href="#/focus"><span class="status-dot" aria-hidden="true"></span>Focus live</a>' : '';
  return `<div class="status-rail" aria-label="App status">${update}${active}${connectivity}</div>`;
}

function nav(model: ViewModel): string {
  const entrainActive = isAudioRoute(model.route);
  const focusActive = model.route === 'focus';
  const timelineActive = model.route === 'history';
  return `<nav class="audio-tabs" aria-label="Primary">
    <a class="audio-tab${entrainActive ? ' is-active' : ''}" href="#/"${entrainActive ? ' aria-current="page"' : ''} data-testid="tab-entrain"><span>ENTRAIN</span><small>protocol</small></a>
    <a class="audio-tab${focusActive ? ' is-active' : ''}" href="#/focus"${focusActive ? ' aria-current="page"' : ''} data-testid="tab-focus"><span>FOCUS</span><small>brown noise</small></a>
    <a class="timeline-tab${timelineActive ? ' is-active' : ''}" href="#/history"${timelineActive ? ' aria-current="page"' : ''} aria-label="Open session timeline">${icon('history')}<span>Timeline</span></a>
  </nav>`;
}

function shell(model: ViewModel, content: string, options: { compactHeader?: boolean; noNav?: boolean } = {}): string {
  return `<div class="app-frame${model.focusActive ? ' has-live-focus' : ''}">
    <header class="topbar${options.compactHeader ? ' topbar-compact' : ''}">
      <a class="brand" href="#/" aria-label="ENTRAIN home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>ENTRAIN</span></a>
      ${statusRail(model)}
    </header>
    <main id="main" class="main-stage" tabindex="-1">${content}</main>
    ${options.noNav ? '' : nav(model)}
  </div>`;
}

export function renderView(model: ViewModel): string {
  switch (model.route) {
    case 'home': return renderHome(model);
    case 'original-setup': return renderOriginalSetup(model);
    case 'original-preflight': return renderPreflight(model);
    case 'original-session': return renderSession(model);
    case 'original-complete': return renderComplete(model);
    case 'focus': return renderFocus(model);
    case 'history': return renderHistory(model);
    case 'lab': return renderFocus(model);
    case 'lab-omission': return renderFocus(model);
    case 'research': return renderHistory(model);
    case 'settings': return renderSettings(model);
  }
}

function todayPreview(model: ViewModel): string {
  const day = model.timeline[0];
  if (!day) return `<div class="today-preview"><span class="muted-label">TODAY</span><strong>0m</strong><a href="#/history">Open timeline ${icon('back')}</a></div>`;
  const first = day.entries[0];
  const last = day.entries.at(-1);
  return `<div class="today-preview"><div><span class="muted-label">${esc(day.label.toUpperCase())}</span><strong>${formatDuration(day.durationMs)}</strong></div><div class="today-preview-meta"><span>${day.entries.length} session${day.entries.length === 1 ? '' : 's'}</span>${first && last ? `<span>${formatTime(first.segmentStartedAt)}–${formatTime(last.segmentEndedAt)}</span>` : ''}</div><a href="#/history">Timeline ${icon('back')}</a></div>`;
}

function renderHome(model: ViewModel): string {
  const content = `<section class="instrument-home route-enter" aria-labelledby="home-title" data-testid="entrain-tab">
    <div class="instrument-heading"><div class="heading-meta"><span class="kicker">DIRECT AUDIO</span><span class="heading-index">01 / 02</span></div><h1 id="home-title">ENTRAIN</h1><p>Choose a rate. Keep the point still.</p></div>
    <div class="glass-instrument entrain-instrument">
      <div class="instrument-topline"><span>SAWTOOTH</span><span>15—20 Hz / source range</span></div>
      <div class="liquid-stage entrain-stage" aria-hidden="true">
        <canvas class="liquid-canvas" data-liquid-canvas data-liquid-tone="entrain"></canvas>
        <div class="glass-plane"></div>
        <svg class="trace-plot" viewBox="0 0 720 220" preserveAspectRatio="none">
          <path class="trace-grid" d="M0 55H720M0 110H720M0 165H720M90 0V220M180 0V220M270 0V220M360 0V220M450 0V220M540 0V220M630 0V220" />
          <path class="trace-line trace-line-soft" d="M0 151L28 78L28 151L88 78L88 151L148 78L148 151L208 78L208 151L268 78L268 151L328 78L328 151L388 78L388 151L448 78L448 151L508 78L508 151L568 78L568 151L628 78L628 151L688 78L688 151L720 112" />
          <path class="trace-line" d="M0 151L28 78L28 151L88 78L88 151L148 78L148 151L208 78L208 151L268 78L268 151L328 78L328 151L388 78L388 151L448 78L448 151L508 78L508 151L568 78L568 151L628 78L628 151L688 78L688 151L720 112" />
        </svg>
        <span class="stage-label">source shape / visual target stays still</span>
      </div>
      <div class="control-heading"><span>RATE</span><span>0.1 Hz steps</span></div>
      <div class="rate-readout" aria-live="polite"><strong id="rate-value">${model.rateHz.toFixed(1)}</strong><span>Hz</span></div>
      <input id="rate-slider" class="precision-slider" type="range" min="15" max="20" step="0.1" value="${model.rateHz.toFixed(1)}" aria-label="ENTRAIN rate in hertz" aria-valuetext="${model.rateHz.toFixed(1)} hertz" />
      <div class="slider-labels" aria-hidden="true"><span>15</span><span>17.5</span><span>20</span></div>
      <div class="instrument-actions"><button class="primary-button" type="button" data-action="open-preflight" data-testid="start-entrain">Start ENTRAIN <span aria-hidden="true">↗</span></button><a class="quiet-link" href="#/original" data-testid="original-card">Open setup</a></div>
    </div>
    ${todayPreview(model)}
  </section>`;
  return shell(model, content);
}

function renderFocus(model: ViewModel): string {
  const interrupted = model.focusActive && model.focusInterrupted;
  const control = !model.focusActive
    ? '<button class="primary-button focus-start" type="button" data-action="start-focus" data-testid="focus-start">Start brown noise <span aria-hidden="true">↗</span></button>'
    : interrupted
      ? '<button class="primary-button focus-start" type="button" data-action="resume-focus">Resume Focus</button>'
      : '<button class="stop-button focus-stop" type="button" data-action="stop-focus" data-testid="focus-stop"><span class="stop-square" aria-hidden="true"></span>Stop Focus</button>';
  const activeInfo = model.focusActive && model.focusStartedAt ? `<span class="live-session">Started ${formatTime(model.focusStartedAt)}${interrupted ? ' · paused' : ''}</span>` : '<span class="live-session">Ready when you are</span>';
  const content = `<section class="instrument-home focus-home route-enter" aria-labelledby="focus-title" data-testid="focus-tab">
    <div class="instrument-heading"><div class="heading-meta"><span class="kicker">BROWN NOISE</span><span class="heading-index">02 / 02</span></div><h1 id="focus-title">FOCUS</h1><p>A steady, adjustable masking layer.</p></div>
    <div class="glass-instrument focus-instrument">
      <div class="instrument-topline"><span>BROWN NOISE</span><span>${model.focusActive ? 'PLAYING' : 'STANDBY'}</span></div>
      <div class="liquid-stage focus-stage" aria-hidden="true">
        <canvas class="liquid-canvas" data-liquid-canvas data-liquid-tone="focus"></canvas>
        <div class="glass-plane"></div>
        <div class="focus-cloud cloud-a"></div><div class="focus-cloud cloud-b"></div><div class="focus-cloud cloud-c"></div>
        <svg class="focus-spectrum" viewBox="0 0 720 220" preserveAspectRatio="none"><path d="M0 132 C54 124 72 152 119 139 S181 92 226 121 S286 168 338 135 S397 84 448 121 S510 163 558 136 S638 101 720 130" /><path d="M0 147 C54 140 72 164 119 151 S181 105 226 134 S286 180 338 147 S397 97 448 134 S510 175 558 148 S638 114 720 143" /></svg>
        <span class="stage-label">slow field / audio stays primary</span>
      </div>
      <div class="control-heading"><span>LEVEL</span><span>40—65 dB reference</span></div>
      <div class="focus-readout"><strong id="focus-level-value">${model.focusLevelDb} dB</strong><span>not calibrated SPL</span></div>
      <input id="focus-level" class="precision-slider focus-slider" type="range" min="40" max="65" step="1" value="${model.focusLevelDb}" aria-label="Brown noise device-level reference" aria-valuetext="${model.focusLevelDb} dB device-level reference" />
      <div class="slider-labels" aria-hidden="true"><span>40</span><span>49</span><span>65</span></div>
      <div class="level-stepper" aria-label="Fine focus level adjustment"><button class="icon-button" type="button" data-action="focus-level-down" aria-label="Decrease focus level by 1 decibel">−</button><span>lowest level that masks</span><button class="icon-button" type="button" data-action="focus-level-up" aria-label="Increase focus level by 1 decibel">+</button></div>
      <div class="instrument-actions">${control}</div>
      ${activeInfo}
    </div>
    <div class="focus-note"><strong>47–52 dB reference.</strong><span>Start low · add ~3 dB only if needed · not calibrated SPL.</span></div>
    ${todayPreview(model)}
  </section>`;
  return shell(model, content);
}

function backBar(label: string, href: string): string {
  return `<div class="context-bar"><a class="back-link" href="${href}">${icon('back')}<span>${esc(label)}</span></a></div>`;
}

function renderOriginalSetup(model: ViewModel): string {
  const content = `${backBar('ENTRAIN', '#/')}
    <section class="compact-page route-enter" aria-labelledby="setup-title">
      <div class="compact-heading"><span class="kicker">ENTRAIN / SETUP</span><h1 id="setup-title">Choose the rate.</h1></div>
      <div class="glass-instrument rate-instrument" data-testid="rate-instrument">
        <div class="rate-readout"><strong id="rate-value">${model.rateHz.toFixed(1)}</strong><span>Hz</span></div>
        <input id="rate-slider" class="precision-slider" type="range" min="15" max="20" step="0.1" value="${model.rateHz.toFixed(1)}" aria-label="ENTRAIN rate in hertz" aria-valuetext="${model.rateHz.toFixed(1)} hertz" />
        <div class="slider-labels" aria-hidden="true"><span>15</span><span>17.5</span><span>20</span></div>
        <div class="level-stepper" aria-label="Fine rate adjustment"><button class="icon-button" type="button" data-action="rate-down" aria-label="Decrease rate by 0.1 hertz">−</button><span>0.1 Hz steps</span><button class="icon-button" type="button" data-action="rate-up" aria-label="Increase rate by 0.1 hertz">+</button></div>
      </div>
      <div class="compact-actions"><button class="primary-button" type="button" data-action="open-preflight" data-testid="continue-preflight">Continue ↗</button><span class="micro-note">Direct sawtooth · headphones recommended</span></div>
    </section>`;
  return shell(model, content);
}

function renderPreflight(model: ViewModel): string {
  const calibration = model.canStartSession
    ? `<div class="inline-success">${icon('check')} Ready</div>`
    : '<button class="secondary-button" type="button" data-action="calibrate" data-testid="calibrate">Check audio</button>';
  const content = `${backBar('Rate', '#/original')}
    <section class="compact-page route-enter" aria-labelledby="preflight-title">
      <div class="compact-heading"><span class="kicker">ENTRAIN / PREFLIGHT</span><h1 id="preflight-title">Quiet first.</h1><p>Set a comfortable device level. Stop if the sound feels unpleasant.</p></div>
      <div class="glass-instrument preflight-card"><div class="preflight-row"><span>Output</span><strong>Headphones recommended</strong></div><div class="preflight-row"><span>Signal</span><strong>${model.rateHz.toFixed(1)} Hz sawtooth</strong></div><div class="preflight-row"><span>Audio check</span><div>${calibration}${model.calibrationMessage ? `<span class="micro-note">${esc(model.calibrationMessage)}</span>` : ''}</div></div></div>
      ${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}
      <button class="primary-button full-button" type="button" data-action="start-session" ${model.canStartSession ? '' : 'disabled'} data-testid="start-session">Begin session ↗</button>
    </section>`;
  return shell(model, content);
}

function renderSession(model: ViewModel): string {
  const interrupted = model.sessionInterrupted;
  const wakeText = model.wakeLock === 'active' ? 'screen awake' : model.wakeLock === 'unsupported' ? 'wake lock unavailable' : 'screen state';
  const content = `<section class="session-field" aria-labelledby="session-title" data-testid="session-field">
    <div class="session-topline"><span>ENTRAIN · ${model.rateHz.toFixed(1)} Hz</span><span>${esc(wakeText)}</span></div>
    <div class="anchor-stage"><h1 id="session-title" class="visually-hidden">ENTRAIN active session</h1><div class="anchor-point" data-testid="anchor-point" role="img" aria-label="Stationary visual point"><span></span></div><p class="session-instruction">Audio on. Point still.<span class="visually-hidden"> The point itself will not change.</span></p></div>
    <div class="session-controls">${interrupted ? `<div class="interrupt-card" role="status"><strong>Session paused</strong><button class="primary-button" type="button" data-action="resume-session">Resume</button></div>` : '<button class="stop-button" type="button" data-action="stop-session" data-testid="stop-session"><span class="stop-square" aria-hidden="true"></span>End session</button>'}</div>
  </section>`;
  return `<div class="session-frame">${content}</div>`;
}

function renderComplete(model: ViewModel): string {
  const content = `<section class="compact-page completion-page route-enter" aria-labelledby="complete-title"><div class="completion-mark" aria-hidden="true">${icon('check')}</div><span class="kicker">ENTRAIN / SAVED</span><h1 id="complete-title">Session complete.</h1><div class="summary-grid"><div><span>Rate</span><strong>${model.rateHz.toFixed(1)} Hz</strong></div><div><span>Duration</span><strong>${formatDuration(model.completedDurationMs)}</strong></div><div><span>Audio</span><strong>${model.completedSampleRate ? `${Math.round(model.completedSampleRate).toLocaleString()} Hz` : '—'}</strong></div></div>${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}<div class="compact-actions"><a class="primary-button button-link" href="#/">Back to ENTRAIN</a><a class="quiet-link" href="#/history">Open timeline</a></div></section>`;
  return shell(model, content);
}

function timelineEntry(entry: TimelineEntry): string {
  const record = entry.record;
  const title = record.kind === 'focus' ? 'Focus / brown noise' : `ENTRAIN / ${record.rateHz.toFixed(1)} Hz`;
  const detail = record.kind === 'focus' ? `${record.levelDb} dB ref` : 'direct sawtooth';
  const breakMarkup = entry.breakAfterPreviousMs !== null && entry.breakAfterPreviousMs > 0
    ? `<div class="timeline-break"><span></span><strong>${formatDuration(entry.breakAfterPreviousMs)} break</strong></div>`
    : '';
  const continuation = entry.continuesFromPreviousDay ? '<span class="timeline-note">continued from prior day</span>' : entry.continuesIntoNextDay ? '<span class="timeline-note">continues overnight</span>' : '';
  return `${breakMarkup}<li class="timeline-entry"><div class="timeline-time"><strong>${formatTime(entry.segmentStartedAt)}</strong><span>${formatTime(entry.segmentEndedAt)}</span></div><div class="timeline-line" aria-hidden="true"><i></i></div><div class="timeline-session"><strong>${title}</strong><span>${formatDuration(entry.durationMs)} · ${detail}</span>${continuation}</div></li>`;
}

function timelineDay(day: DailyTimeline): string {
  return `<section class="day-block"><div class="day-heading"><div><span class="kicker">${esc(day.label)}</span><strong>${formatDuration(day.durationMs)}</strong></div><span>${day.entries.length} session${day.entries.length === 1 ? '' : 's'}</span></div><ol class="timeline-list">${day.entries.map(timelineEntry).join('')}</ol></section>`;
}

function renderHistory(model: ViewModel): string {
  const list = model.timeline.length
    ? model.timeline.map(timelineDay).join('')
    : '<div class="empty-state"><div>No sessions yet</div><a class="primary-button button-link" href="#/">Start ENTRAIN</a></div>';
  const content = `<section class="timeline-page route-enter" aria-labelledby="history-title"><div class="timeline-heading"><div><span class="kicker">LOCAL TIMELINE</span><h1 id="history-title">Timeline</h1></div><a class="quiet-link" href="#/">Close</a></div><p class="timeline-rule">Overnight sessions appear on both days; totals count each session once.</p>${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}<div class="timeline-days">${list}</div>${model.records.length ? `<div class="timeline-actions"><button class="secondary-button" type="button" data-action="export-json">Export JSON</button><button class="secondary-button" type="button" data-action="export-csv">Export CSV</button><button class="danger-button" type="button" data-action="delete-history">Delete history</button></div>` : ''}</section>`;
  return shell(model, content);
}

function renderSettings(model: ViewModel): string {
  const p = model.preferences;
  const content = `<section class="compact-page route-enter" aria-labelledby="settings-title"><div class="compact-heading"><span class="kicker">DEVICE</span><h1 id="settings-title">Settings.</h1></div>${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}<fieldset class="glass-instrument setting-card"><legend>Appearance</legend><div class="segmented-control">${(['system', 'dark', 'light'] as const).map(value => `<label><input type="radio" name="appearance" value="${value}" ${p.appearance === value ? 'checked' : ''}><span>${value[0]?.toUpperCase()}${value.slice(1)}</span></label>`).join('')}</div></fieldset><label class="toggle-row"><span><strong>High contrast</strong></span><input type="checkbox" data-setting="highContrast" ${p.highContrast ? 'checked' : ''}></label><label class="toggle-row"><span><strong>Reduce transparency</strong></span><input type="checkbox" data-setting="reducedTransparency" ${p.reducedTransparency ? 'checked' : ''}></label></section>`;
  return shell(model, content);
}
