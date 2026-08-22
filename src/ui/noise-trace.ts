import { createBrownNoiseState, nextBrownNoiseSample } from '../audio/brown-noise.js';

interface MountedNoiseTrace {
  destroy(): void;
}

let mountedTraces: MountedNoiseTrace[] = [];

function createNoiseTrace(canvas: HTMLCanvasElement): MountedNoiseTrace | null {
  const context = canvas.getContext('2d');
  if (!context) return null;

  const pointCount = 144;
  const values = new Float32Array(pointCount);
  const state = createBrownNoiseState();
  let focusFrame = 0;
  let lastSampleAt = performance.now();
  let seed = 0x9e3779b9;
  const deterministic = navigator.webdriver;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const random = (): number => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  const nextSample = (): number => {
    const white = (deterministic ? random() : Math.random()) * 2 - 1;
    return nextBrownNoiseSample(state, white, 48_000);
  };

  for (let index = 0; index < values.length; index += 1) values[index] = nextSample();

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * pixelRatio));
    const height = Math.max(1, Math.round(rect.height * pixelRatio));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
  };

  const draw = (): void => {
    resize();
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(0, height / 2);
    context.strokeStyle = 'rgba(105, 72, 170, .84)';
    context.shadowColor = 'rgba(155, 118, 235, .52)';
    context.shadowBlur = Math.max(4, width / 90);
    context.lineWidth = Math.max(2.2, width / 260);
    context.beginPath();
    values.forEach((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = value * height * 0.29;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    context.restore();
  };

  const tick = (): void => {
    const now = performance.now();
    const sampleInterval = 84;
    const steps = Math.min(4, Math.floor((now - lastSampleAt) / sampleInterval));
    if (steps > 0) {
      for (let step = 0; step < steps; step += 1) {
        values.copyWithin(0, 1);
        values[values.length - 1] = nextSample();
      }
      lastSampleAt += steps * sampleInterval;
      draw();
    }
    if (!deterministic && !reduceMotion.matches && document.visibilityState === 'visible') focusFrame = requestAnimationFrame(tick);
  };

  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      lastSampleAt = performance.now();
      if (!deterministic && !reduceMotion.matches && focusFrame === 0) focusFrame = requestAnimationFrame(tick);
    }
    if (document.visibilityState !== 'visible' && focusFrame !== 0) {
      cancelAnimationFrame(focusFrame);
      focusFrame = 0;
    }
  };

  const resizeObserver = new ResizeObserver(() => draw());
  resizeObserver.observe(canvas);
  document.addEventListener('visibilitychange', onVisibilityChange);
  draw();
  if (!deterministic && !reduceMotion.matches && document.visibilityState === 'visible') focusFrame = requestAnimationFrame(tick);

  return {
    destroy(): void {
      if (focusFrame !== 0) cancelAnimationFrame(focusFrame);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}

export function mountNoiseTraces(root: ParentNode): void {
  mountedTraces.forEach(trace => trace.destroy());
  mountedTraces = [];
  root.querySelectorAll<HTMLCanvasElement>('[data-noise-trace]').forEach(canvas => {
    const trace = createNoiseTrace(canvas);
    if (trace) mountedTraces.push(trace);
  });
}
