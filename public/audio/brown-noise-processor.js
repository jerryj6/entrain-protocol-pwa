class BrownNoiseProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'depth', defaultValue: 65, minValue: 1, maxValue: 400, automationRate: 'k-rate' },
      { name: 'lowPassCutoff', defaultValue: 4000, minValue: 20, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'speed', defaultValue: 4000, minValue: 100, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'level', defaultValue: 0.88, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.brown = 0;
    this.lowPass = 0;
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output) return true;
    const depth = parameters.depth[0] ?? 65;
    const cutoff = parameters.lowPassCutoff[0] ?? 4000;
    const speed = parameters.speed[0] ?? 4000;
    const level = parameters.level[0] ?? 0.88;
    const depthRatio = depth / Math.max(1, speed);
    const cutoffHz = Math.min(cutoff, sampleRate * 0.45);
    const cutoffAlpha = 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
    const frameLength = output[0]?.length ?? 0;
    for (let index = 0; index < frameLength; index += 1) {
      const white = Math.random() * 2 - 1;
      this.brown = (this.brown + white * depthRatio) / (1 + depthRatio);
      this.lowPass += (this.brown - this.lowPass) * cutoffAlpha;
      const sample = Math.max(-1, Math.min(1, this.lowPass * 3.5 * level));
      for (const channel of output) channel[index] = sample;
    }
    return true;
  }
}

registerProcessor('brown-noise', BrownNoiseProcessor);
