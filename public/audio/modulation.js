// Linear-phase 200–1000 Hz FIR. Convolver normalization must stay disabled.
export function modulationImpulse(rate) {
  const size = 2 * Math.round(1024 * rate / 48000) + 1;
  const middle = (size - 1) / 2, taps = new Float32Array(size);
  let scale = 0;
  for (let i = 0; i < size; i++) {
    const t = i - middle;
    const ideal = t === 0 ? 2 * (1000 - 200) / rate :
      (Math.sin(2 * Math.PI * 1000 * t / rate) - Math.sin(2 * Math.PI * 200 * t / rate)) / (Math.PI * t);
    taps[i] = ideal * (.54 - .46 * Math.cos(2 * Math.PI * i / (size - 1)));
    scale += taps[i] * Math.cos(2 * Math.PI * 600 * t / rate);
  }
  for (let i = 0; i < size; i++) taps[i] /= scale;
  return taps;
}
