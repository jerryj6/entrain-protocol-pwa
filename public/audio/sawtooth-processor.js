class DirectSawtoothProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rate', defaultValue: 17.5, minValue: 15, maxValue: 20, automationRate: 'k-rate' }
    ];
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output) return true;
    const rate = parameters.rate[0] ?? 17.5;
    for (let channelIndex = 0; channelIndex < output.length; channelIndex += 1) {
      const channel = output[channelIndex];
      if (!channel) continue;
      for (let i = 0; i < channel.length; i += 1) {
        const frame = currentFrame + i;
        const phase = ((frame * rate) / sampleRate) % 1;
        channel[i] = 2 * phase - 1;
      }
    }
    return true;
  }
}

registerProcessor('direct-sawtooth', DirectSawtoothProcessor);
