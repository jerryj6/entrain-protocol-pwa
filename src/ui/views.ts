import type { HistoryRecord, TestRunRecord } from '../domain/protocol.js';
import type { Route } from '../app/routes.js';
import type { WakeLockStatus } from '../pwa/wakeLock.js';
import type { UiPreferences } from '../accessibility/preferences.js';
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
  readonly preferences: UiPreferences;
  readonly lab: LabViewModel;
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
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes > 0 ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function statusRail(model: ViewModel): string {
  const connectivity = model.online
    ? '<span class="status-chip"><span class="status-dot" aria-hidden="true"></span>On device</span>'
    : `<span class="status-chip">${icon('offline')}Offline · ready</span>`;
  const update = model.updateAvailable ? '<button class="status-chip status-chip-action" type="button" data-action="apply-update" aria-label="Reload to apply app update">Reload update</button>' : '';
  return `<div class="status-rail" aria-label="App status">${update}${connectivity}</div>`;
}

function nav(model: ViewModel): string {
  const links: Array<[string, string, ReturnType<typeof icon>]> = [
    ['#/', 'Home', icon('wave')],
    ['#/history', 'History', icon('history')],
    ['#/research', 'Method', icon('book')],
    ['#/settings', 'Settings', icon('settings')]
  ];
  return `<nav class="tab-rail" aria-label="Primary">${links.map(([href, label, glyph]) => {
    const path = href.slice(1) || '/';
    const active = (model.route === 'home' && path === '/') ||
      (model.route === 'history' && path === '/history') ||
      (model.route === 'research' && path === '/research') ||
      (model.route === 'settings' && path === '/settings');
    return `<a href="${href}" class="tab-item${active ? ' is-active' : ''}"${active ? ' aria-current="page"' : ''}>${glyph}<span>${label}</span></a>`;
  }).join('')}</nav>`;
}

function shell(model: ViewModel, content: string, options: { compactHeader?: boolean; noNav?: boolean } = {}): string {
  return `<div class="app-frame">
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
    case 'lab': return renderLab(model);
    case 'lab-omission': return renderOmission(model);
    case 'history': return renderHistory(model);
    case 'research': return renderResearch(model);
    case 'settings': return renderSettings(model);
  }
}

function renderHome(model: ViewModel): string {
  const content = `<section class="hero-stack route-enter" aria-labelledby="home-title">
    <div class="hero-kicker"><span class="micro-line"></span>Protocol instrument · local first</div>
    <h1 id="home-title" class="display-title">Listen precisely.<br><span>Measure separately.</span></h1>
    <p class="hero-copy">A source-locked listening protocol and an independent psychophysics lab. No account, cloud history, or telemetry.</p>
    <div class="mode-grid">
      <a class="mode-card mode-card-primary" href="#/original" data-testid="original-card">
        <div class="mode-card-top"><span class="mode-index">01</span><span class="mode-glyph">${icon('wave')}</span></div>
        <div class="mode-copy"><span class="eyebrow">Original Protocol</span><h2>15–20 Hz<br>literal sawtooth</h2><p>Source-locked. Stationary visual point. You decide when to end.</p></div>
        <span class="card-action">Configure <span aria-hidden="true">→</span></span>
      </a>
      <a class="mode-card" href="#/lab" data-testid="lab-card">
        <div class="mode-card-top"><span class="mode-index">02</span><span class="mode-glyph">${icon('lab')}</span></div>
        <div class="mode-copy"><span class="eyebrow">Test Lab</span><h2>Measure<br>what you detect</h2><p>Randomized omission detection with signal-detection metrics. Kept separate from training.</p></div>
        <span class="card-action">Open lab <span aria-hidden="true">→</span></span>
      </a>
    </div>
    <div class="trust-strip">
      <span>${icon('lock')} Data stays on this device</span>
      <span>${icon('offline')} Core paths work after first load</span>
    </div>
  </section>`;
  return shell(model, content);
}

function backBar(label: string, href: string): string {
  return `<div class="context-bar"><a class="back-link" href="${href}">${icon('back')}<span>${esc(label)}</span></a></div>`;
}

function renderOriginalSetup(model: ViewModel): string {
  const content = `${backBar('Home', '#/')}
    <section class="instrument-page route-enter" aria-labelledby="setup-title">
      <div class="section-intro">
        <span class="eyebrow">Original Protocol · literal implementation</span>
        <h1 id="setup-title">Set the event rate.</h1>
        <p>The supplied protocol recommends beginning in the 15–20 Hz range. ENTRAIN does not select an “optimal” rate inside that range.</p>
      </div>
      <div class="rate-instrument" data-testid="rate-instrument">
        <div class="rate-readout" aria-live="polite"><span id="rate-value">${model.rateHz.toFixed(1)}</span><small>Hz</small></div>
        <input id="rate-slider" class="rate-slider" type="range" min="15" max="20" step="0.1" value="${model.rateHz.toFixed(1)}" aria-label="Original Protocol event rate in hertz" aria-valuetext="${model.rateHz.toFixed(1)} hertz" />
        <div class="rate-axis" aria-hidden="true"><span>15</span><span>16</span><span>17</span><span>18</span><span>19</span><span>20</span></div>
        <div class="rate-stepper" aria-label="Fine rate adjustment">
          <button class="icon-button" type="button" data-action="rate-down" aria-label="Decrease rate by 0.1 hertz">−</button>
          <span>0.1 Hz steps</span>
          <button class="icon-button" type="button" data-action="rate-up" aria-label="Increase rate by 0.1 hertz">+</button>
        </div>
      </div>
      <div class="provenance-panel">
        <div><span class="eyebrow">Signal definition</span><strong>Direct low-frequency sawtooth</strong><p>Canonical ramp: x(t) = 2·fraction(rate·t) − 1. No hidden carrier in Original Protocol.</p></div>
        <details><summary>Why “literal”?</summary><p>The supplied thread later names a tone generator and specifies sawtooth. The named tool applies the chosen waveform at the entered frequency, so this mode preserves that literal behavior. A carrier-gated isochronic interpretation is documented separately in Method/Test Lab and is not substituted here.</p></details>
      </div>
      <div class="action-stack">
        <button class="primary-button" type="button" data-action="open-preflight" data-testid="continue-preflight">Continue to preflight <span aria-hidden="true">→</span></button>
        <p class="fine-print">Your selected playback rate is a stimulus setting. It does not show that you consciously distinguish every event.</p>
      </div>
    </section>`;
  return shell(model, content, { noNav: true });
}

function renderPreflight(model: ViewModel): string {
  const calibration = model.canStartSession
    ? `<div class="inline-success">${icon('check')} Calibration complete. Start remains low and user-controlled.</div>`
    : `<button class="secondary-button" type="button" data-action="calibrate" data-testid="calibrate">Play a short, quiet check</button>`;
  const content = `${backBar('Rate', '#/original')}
    <section class="preflight-page route-enter" aria-labelledby="preflight-title">
      <div class="section-intro"><span class="eyebrow">Preflight</span><h1 id="preflight-title">Quiet first. Then deliberate.</h1><p>The direct 15–20 Hz waveform can reproduce differently across headphones and speakers. Begin at a comfortable device volume and stop if the sound is unpleasant.</p></div>
      <ol class="preflight-list">
        <li><span>01</span><div><strong>Choose your output</strong><p>Use an output you can control. The source mentions headphones; ENTRAIN does not require a specific model.</p></div></li>
        <li><span>02</span><div><strong>Set a comfortable device volume</strong><p>ENTRAIN begins at low digital gain. Its percentage/gain is not a calibrated sound-pressure measurement.</p></div></li>
        <li><span>03</span><div><strong>Check the signal</strong><p>This explicit tap creates/resumes the AudioContext and plays a brief low-gain sample.</p>${calibration}${model.calibrationMessage ? `<p class="micro-note">${esc(model.calibrationMessage)}</p>` : ''}</div></li>
      </ol>
      ${model.errorMessage ? `<div class="error-panel" role="alert">${esc(model.errorMessage)}</div>` : ''}
      <div class="action-stack"><button class="primary-button" type="button" data-action="start-session" ${model.canStartSession ? '' : 'disabled'} data-testid="start-session">Begin session</button><p class="fine-print">No countdown or prescribed duration. End whenever you choose.</p></div>
    </section>`;
  return shell(model, content, { noNav: true });
}

function renderSession(model: ViewModel): string {
  const interrupted = model.sessionInterrupted;
  const wakeText = model.wakeLock === 'active' ? 'Screen awake requested' : model.wakeLock === 'unsupported' ? 'Wake Lock unavailable' : model.wakeLock === 'denied' ? 'Wake Lock not granted' : 'Wake Lock checking';
  const content = `<section class="session-field" aria-labelledby="session-title" data-testid="session-field">
    <div class="session-topline"><span>Original · ${model.rateHz.toFixed(1)} Hz</span><span>${esc(wakeText)}</span></div>
    <div class="anchor-stage">
      <h1 id="session-title" class="visually-hidden">Original Protocol active session</h1>
      <div class="anchor-point" data-testid="anchor-point" role="img" aria-label="Stationary visual point"><span></span></div>
      <p class="session-instruction">Keep your gaze on the point. With each event you perceive, voluntarily intensify your attention on it. The point itself will not change.</p>
    </div>
    <div class="session-controls">
      ${interrupted ? `<div class="interrupt-card" role="status"><strong>Session paused</strong><span>The page left the foreground. Resume explicitly when ready.</span><button class="primary-button" type="button" data-action="resume-session">Resume</button></div>` : `<button class="stop-button" type="button" data-action="stop-session" data-testid="stop-session"><span class="stop-square" aria-hidden="true"></span>End session</button>`}
    </div>
  </section>`;
  return `<div class="session-frame">${content}</div>`;
}

function renderComplete(model: ViewModel): string {
  const content = `<section class="completion-page route-enter" aria-labelledby="complete-title">
    <div class="completion-mark" aria-hidden="true">${icon('check')}</div>
    <span class="eyebrow">Saved on this device</span>
    <h1 id="complete-title">Session complete.</h1>
    <div class="summary-grid">
      <div><span>Rate</span><strong>${model.rateHz.toFixed(1)} Hz</strong></div>
      <div><span>Elapsed</span><strong>${formatDuration(model.completedDurationMs)}</strong></div>
      <div><span>Audio sample rate</span><strong>${model.completedSampleRate ? `${Math.round(model.completedSampleRate).toLocaleString()} Hz` : '—'}</strong></div>
    </div>
    <p class="completion-copy">The record stores what was played and how long this run lasted. It does not infer whether every event was consciously discriminated.</p>
    ${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}
    <div class="action-stack"><a class="primary-button button-link" href="#/lab">Open independent Test Lab</a><a class="text-link" href="#/">Return home</a></div>
  </section>`;
  return shell(model, content, { noNav: true });
}

function renderLab(model: ViewModel): string {
  const content = `${backBar('Home', '#/')}
    <section class="lab-page route-enter" aria-labelledby="lab-title">
      <div class="section-intro"><span class="eyebrow">Independent measurement</span><h1 id="lab-title">Test Lab.</h1><p>Measure ordinary auditory detection behavior without changing Original Protocol. Results describe performance on the task only.</p></div>
      <div class="lab-grid">
        <a class="experiment-card" href="#/lab/omission"><span class="experiment-number">01</span><div><span class="eyebrow">Available</span><h2>Omission detection</h2><p>Randomized signal-present and catch trials. Reports hits, misses, false alarms, correct rejections, d′, criterion, and response latency.</p></div><span class="experiment-arrow" aria-hidden="true">→</span></a>
        <article class="experiment-card is-muted" aria-disabled="true"><span class="experiment-number">02</span><div><span class="eyebrow">Specified · not in this RC</span><h2>Two-interval forced choice</h2><p>Engineering specification retained for a later independently gated implementation.</p></div></article>
        <article class="experiment-card is-muted" aria-disabled="true"><span class="experiment-number">03</span><div><span class="eyebrow">Specified · not in this RC</span><h2>Frequency discrimination</h2><p>Distinct from counting every event; planned as a separate measurement paradigm.</p></div></article>
      </div>
    </section>`;
  return shell(model, content, { noNav: true });
}

function renderOmission(model: ViewModel): string {
  const lab = model.lab;
  let body: string;
  if (lab.result) {
    body = `<div class="result-panel" data-testid="lab-result">
      <div class="result-hero"><span class="eyebrow">Observed task result</span><strong>${lab.result.dPrime.toFixed(2)}</strong><span>d′</span></div>
      <div class="metric-grid"><div><span>Hits</span><strong>${lab.result.hits}</strong></div><div><span>Misses</span><strong>${lab.result.misses}</strong></div><div><span>False alarms</span><strong>${lab.result.falseAlarms}</strong></div><div><span>Correct rejects</span><strong>${lab.result.correctRejections}</strong></div><div><span>Criterion</span><strong>${lab.result.criterion.toFixed(2)}</strong></div><div><span>Median response</span><strong>${lab.result.medianLatencyMs === null ? '—' : `${Math.round(lab.result.medianLatencyMs)} ms`}</strong></div></div>
      <p>These metrics summarize this randomized detection task. They are not a diagnostic or a measure of the claims in the supplied source.</p>
      <div class="action-row"><button class="secondary-button" type="button" data-action="lab-reset">Run again</button><a class="text-link" href="#/history">View local history</a></div>
    </div>`;
  } else if (!lab.active) {
    body = `<div class="lab-instructions"><div class="protocol-tag">20 trials · 50% omission-present · seeded schedule</div><h2>Listen for a missing cycle.</h2><p>Each interval contains the same direct sawtooth signal used by the literal implementation. On half the trials, one eligible cycle is replaced with silence. After each interval, answer whether you detected an omission.</p><p>Keep your device volume comfortable. You can stop by leaving this screen; an interrupted run is not scored as complete.</p><button class="primary-button" type="button" data-action="lab-begin" data-testid="lab-begin">Begin 20-trial run</button></div>`;
  } else {
    const progress = `${Math.min(lab.trialIndex + 1, lab.trialCount)} / ${lab.trialCount}`;
    body = `<div class="trial-panel">
      <div class="trial-progress"><span>Trial</span><strong>${progress}</strong><progress max="${lab.trialCount}" value="${lab.trialIndex}">${progress}</progress></div>
      ${lab.playing ? `<div class="listening-state" aria-live="polite"><div class="listening-glyph" aria-hidden="true">${icon('wave')}</div><strong>Listen</strong><span>Response controls appear when the interval ends.</span></div>` : lab.awaitingResponse ? `<fieldset class="response-field"><legend>Did you detect an omission?</legend><div class="response-grid"><button type="button" class="response-button" data-action="lab-response-yes">Yes</button><button type="button" class="response-button" data-action="lab-response-no">No</button></div></fieldset>` : `<button class="primary-button" type="button" data-action="lab-play-trial">Play trial ${lab.trialIndex + 1}</button>`}
    </div>`;
  }
  const content = `${backBar('Test Lab', '#/lab')}<section class="omission-page route-enter" aria-labelledby="omission-title"><div class="section-intro"><span class="eyebrow">Experiment 01</span><h1 id="omission-title">Omission detection.</h1></div>${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}${body}</section>`;
  return shell(model, content, { noNav: true });
}

function recordCard(record: HistoryRecord): string {
  if (record.kind === 'original') {
    return `<article class="history-card"><div class="history-symbol">${icon('wave')}</div><div class="history-main"><span class="eyebrow">Original Protocol</span><strong>${record.rateHz.toFixed(1)} Hz · ${formatDuration(record.durationMs)}</strong><span>${new Date(record.endedAt).toLocaleString()}</span></div><div class="history-meta"><span>${Math.round(record.audioSampleRate / 100) / 10} kHz audio</span>${record.interrupted ? '<span>Interrupted once+</span>' : '<span>Uninterrupted</span>'}</div></article>`;
  }
  return `<article class="history-card"><div class="history-symbol">${icon('lab')}</div><div class="history-main"><span class="eyebrow">Omission Test</span><strong>d′ ${record.dPrime.toFixed(2)} · ${record.trials} trials</strong><span>${new Date(record.endedAt).toLocaleString()}</span></div><div class="history-meta"><span>H ${record.hits} · M ${record.misses}</span><span>FA ${record.falseAlarms} · CR ${record.correctRejections}</span></div></article>`;
}

function renderHistory(model: ViewModel): string {
  const list = model.records.length ? model.records.map(recordCard).join('') : `<div class="empty-state"><div>${icon('history')}</div><h2>No local records yet.</h2><p>Completed Original sessions and Test Lab runs appear here on this device.</p></div>`;
  const content = `<section class="history-page route-enter" aria-labelledby="history-title"><div class="section-heading"><div><span class="eyebrow">On this device</span><h1 id="history-title">History.</h1></div><span class="record-count">${model.records.length} record${model.records.length === 1 ? '' : 's'}</span></div>${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}<div class="history-list">${list}</div>${model.records.length ? `<div class="history-actions"><button class="secondary-button" type="button" data-action="export-json">${icon('download')} Export JSON</button><button class="secondary-button" type="button" data-action="export-csv">${icon('download')} Export CSV</button><button class="danger-button" type="button" data-action="delete-history">${icon('trash')} Delete all</button></div>` : ''}</section>`;
  return shell(model, content);
}

function renderResearch(model: ViewModel): string {
  const content = `<section class="method-page route-enter" aria-labelledby="method-title">
    <div class="section-heading"><div><span class="eyebrow">Provenance + engineering</span><h1 id="method-title">Method.</h1></div><span class="method-badge">Source locked</span></div>
    <div class="method-stack">
      <article class="method-card"><span class="method-index">01</span><div><h2>What the supplied protocol says</h2><p>It recommends a 15–20 Hz starting range above 13 Hz, asks the listener to attend to individual auditory events, later specifies a sawtooth waveform, and instructs fixation on a visual point while voluntarily intensifying attention with perceived events.</p><p class="source-note">These are attributed source instructions, not scientific validation of the source’s broader claims.</p></div></article>
      <article class="method-card"><span class="method-index">02</span><div><h2>What this implementation means by sawtooth</h2><p>Original Protocol uses a direct low-frequency sawtooth at the selected rate: x(t) = 2·fraction(rate·t) − 1. The Web Audio clock defines the signal. A carrier-gated “isochronic” interpretation is a separate engineering concept and is never silently substituted.</p></div></article>
      <article class="method-card"><span class="method-index">03</span><div><h2>What ENTRAIN does not infer</h2><p>The nominal playback rate is not evidence that every event is consciously discriminated. The stationary visual point does not flash or encode a visual frequency. Test Lab metrics measure responses on their specific tasks only.</p></div></article>
      <article class="method-card"><span class="method-index">04</span><div><h2>Local architecture</h2><p>Completed records are stored in IndexedDB on this device. Export creates local JSON or CSV files. No login, telemetry, remote font, analytics SDK, or session-data endpoint is part of the application.</p></div></article>
    </div>
    <details class="technical-details"><summary>Technical signal details</summary><div><dl><dt>Original variant</dt><dd><code>op_literal_sawtooth</code></dd><dt>Source range</dt><dd>15.0–20.0 Hz</dd><dt>Default preselection</dt><dd>17.5 Hz — midpoint convenience, not claimed optimum</dd><dt>Primary clock</dt><dd>Web Audio render clock / AudioWorklet</dd><dt>Fallback</dt><dd>Web Audio OscillatorNode, sawtooth waveform</dd><dt>Visual behavior</dt><dd>Stationary center point; no audio-coupled visual mutation</dd></dl></div></details>
  </section>`;
  return shell(model, content);
}

function renderSettings(model: ViewModel): string {
  const p = model.preferences;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const content = `<section class="settings-page route-enter" aria-labelledby="settings-title"><div class="section-heading"><div><span class="eyebrow">Interface + device</span><h1 id="settings-title">Settings.</h1></div></div>
    ${model.errorMessage ? `<div class="error-banner" role="alert">${esc(model.errorMessage)}</div>` : ''}
    <div class="settings-group"><h2>Appearance</h2><fieldset class="setting-card"><legend>Theme</legend><div class="segmented-control">${(['system','dark','light'] as const).map(value => `<label><input type="radio" name="appearance" value="${value}" ${p.appearance === value ? 'checked' : ''}><span>${value[0]?.toUpperCase()}${value.slice(1)}</span></label>`).join('')}</div></fieldset><label class="toggle-row"><span><strong>High contrast</strong><small>Strengthen boundaries and text contrast.</small></span><input type="checkbox" data-setting="highContrast" ${p.highContrast ? 'checked' : ''}></label><label class="toggle-row"><span><strong>Reduce transparency</strong><small>Use opaque control surfaces.</small></span><input type="checkbox" data-setting="reducedTransparency" ${p.reducedTransparency ? 'checked' : ''}></label></div>
    <div class="settings-group"><h2>Install on iPhone</h2><div class="setting-card install-card">${standalone ? `<div class="inline-success">${icon('check')} Running as a Home Screen web app.</div>` : `<ol><li>Open ENTRAIN in Safari.</li><li>Tap Share.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Keep <strong>Open as Web App</strong> enabled when the option is shown.</li></ol><p>After the first successful load, the service worker keeps the core shell and audio processor available offline.</p>`}</div></div>
    <div class="settings-group"><h2>Platform capability</h2><div class="capability-list"><div><span>Service worker</span><strong>${'serviceWorker' in navigator ? 'Available' : 'Unavailable'}</strong></div><div><span>Screen Wake Lock</span><strong>${'wakeLock' in navigator ? 'Available' : 'Unavailable'}</strong></div><div><span>Web Audio</span><strong>${'AudioContext' in window ? 'Available' : 'Unavailable'}</strong></div><div><span>Connection</span><strong>${model.online ? 'Online' : 'Offline'}</strong></div></div></div>
    <div class="settings-group"><h2>Sensory safety</h2><div class="setting-card"><p>Use a comfortable listening level. Stop if the sound causes discomfort, dizziness, headache, distress, or other unwanted effects. ENTRAIN does not know your acoustic output level and does not provide a calibrated dB SPL reading.</p></div></div>
  </section>`;
  return shell(model, content);
}
