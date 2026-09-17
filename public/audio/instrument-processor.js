import { sawSample, brownState, brownSample } from './signal.js';
class InstrumentProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [
    { name:'mode', defaultValue:0, automationRate:'k-rate' },
    { name:'rate', defaultValue:17.5, minValue:15, maxValue:20, automationRate:'k-rate' }
  ]; }
  constructor() { super(); this.noise=brownState(); this.sum=0; this.count=0; }
  process(_inputs, outputs, parameters) {
    const channels=outputs[0], mode=parameters.mode[0], rate=parameters.rate[0];
    for(let i=0;i<channels[0].length;i++) {
      const value=mode===1?sawSample(currentFrame+i,rate,sampleRate):mode===2?brownSample(this.noise,Math.random()*2-1,sampleRate):0;
      for(const channel of channels) channel[i]=value;
      if(mode===2) {
        this.sum+=value; this.count++;
        if(this.count>=Math.round(sampleRate/60)) {
          this.port.postMessage({mean:this.sum/this.count,time:(currentFrame+i)/sampleRate});
          this.sum=0; this.count=0;
        }
      }
    }
    return true;
  }
}
registerProcessor('instrument', InstrumentProcessor);
