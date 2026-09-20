export function renderView(): string {
  return `<div class="app-frame" data-mode="entrain">
    <header><span class="brand"><span id="brand-title">Entrain</span><small id="brand-detail">/x/ protocol</small></span><output id="hz">17.5<span> Hz</span></output></header>
    <main>
      <section class="instrument" aria-label="Entrain">
        <div class="scope" aria-hidden="true">
          <div class="glass-root"><canvas class="glass-background"></canvas><div class="glass-plane"></div></div>
          <svg class="trace" viewBox="0 0 720 220" preserveAspectRatio="none"><path id="saw-path"/></svg>
          <canvas id="noise-trace"></canvas>
        </div>
        <div class="controls">
          <div class="slider-shell">
            <canvas class="slider-glass" aria-hidden="true"></canvas>
            <input id="instrument-slider" type="range" min="15" max="20" step=".01" value="17.5" aria-label="Frequency"/>
          </div>
          <div class="ticks" id="rate-ticks"><span>15</span><span>20</span></div>
          <div class="ticks" id="volume-ticks" hidden><button data-volume=".15">Quiet</button><button data-volume=".55">Medium</button><button data-volume="1">Loud</button></div>
          <div class="transport"><button id="play" class="play" aria-label="Start Entrain"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="play-symbol" d="M9 5 20 12 9 19Z"/><path class="pause-symbol" d="M8 6h3v12H8zm5 0h3v12h-3z"/></svg></button></div>
        </div>
        <div class="music-detail" hidden><div class="track-identity"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17V5l10-2v12M9 8l10-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="16" cy="16" rx="3" ry="2"/></svg><div><span id="track-title"></span><small id="track-artist"></small></div></div><button id="modulation" aria-pressed="false">16 Hz AM</button><button id="next-track" aria-label="Next track"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 6 9 6-9 6Z"/><path d="M18 6v12" fill="none" stroke="currentColor" stroke-width="2"/></svg></button></div>
      </section>
      <section class="session" aria-label="Entrain active" hidden><div class="fixation"></div><button id="resume" hidden aria-label="Resume Entrain">Resume</button><button id="end" aria-label="End Entrain"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 16 16M20 4 4 20"/></svg></button></section>
    </main>
    <nav aria-label="Audio"><div class="nav-material" aria-hidden="true"><canvas class="nav-background"></canvas><div class="tab-selection"></div></div><div class="nav-buttons"><button data-tab="entrain" aria-current="page">Entrain</button><button data-tab="focus">Focus</button><button data-tab="music">Music</button></div></nav>
    <p id="error" role="status" hidden></p>
  </div>`;
}
