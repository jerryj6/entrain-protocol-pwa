import { tracks } from '../audio/catalog.js';
export function renderView(): string {
  return `<div class="app-frame" data-mode="entrain">
    <header><span class="brand"><span id="brand-title">Entrain</span><small id="brand-detail">/x/ protocol</small></span><output id="hz">17.5<span> Hz</span></output></header>
    <main id="main">
      <section class="instrument" aria-label="Entrain">
        <div class="scope" aria-hidden="true">
          <div class="glass-root"><canvas class="glass-background"></canvas><div class="glass-plane"></div></div>
          <svg class="trace" viewBox="0 0 720 220" preserveAspectRatio="none"><path id="saw-path"/></svg>
          <canvas id="noise-trace"></canvas>
        </div>
        <div class="music-picker" id="music-picker" hidden><select id="focus-source" aria-label="Focus sound"><option value="">Brown noise</option>${tracks.map(track => `<option value="${track.id}">${track.title} · ${track.artist}</option>`).join('')}</select><button id="modulation" aria-pressed="false" hidden>16 Hz AM</button><a id="music-credit" target="_blank" rel="noopener noreferrer" hidden>CC0 ↗</a></div>
        <div class="controls">
          <div class="controls-material" aria-hidden="true"><canvas class="controls-background"></canvas><div class="control-lens control-thumb"></div><div class="control-lens control-play"></div></div>
          <div id="rate-controls"><input id="rate-slider" type="range" min="15" max="20" step=".01" value="17.5" aria-label="Frequency"/><div class="ticks"><span>15</span><span>20</span></div></div>
          <div id="focus-controls" hidden><input id="focus-level" type="range" min="0" max="2" step=".01" value="1" aria-label="Brown noise level"/><div class="ticks"><button data-level="0">Quiet</button><button data-level="1">Medium</button><button data-level="2">Loud</button></div></div>
          <button id="play" class="play" aria-label="Start Entrain"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5 20 12 9 19Z"/></svg></button>
        </div>
      </section>
      <section class="session" aria-label="Entrain active" hidden><div class="fixation"></div><button id="resume" hidden aria-label="Resume Entrain">Resume</button><button id="end" aria-label="End Entrain"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 16 16M20 4 4 20"/></svg></button></section>
    </main>
    <nav aria-label="Audio"><div class="nav-material" aria-hidden="true"><canvas class="nav-background"></canvas><div class="tab-selection"></div></div><div class="nav-buttons"><button data-tab="entrain" aria-current="page">Entrain</button><button data-tab="focus">Focus</button></div></nav>
    <p id="error" role="status" hidden></p>
  </div>`;
}
