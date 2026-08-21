class BrownNoiseProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.last = 0;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output) return true;
    for (let index = 0; index < output[0].length; index += 1) {
      const white = Math.random() * 2 - 1;
      this.last = (this.last + white * 0.02) / 1.02;
      const sample = Math.max(-1, Math.min(1, this.last * 3.5 * 0.08));
      for (const channel of output) channel[index] = sample;
    }
    return true;
  }
}

registerProcessor('brown-noise', BrownNoiseProcessor);
