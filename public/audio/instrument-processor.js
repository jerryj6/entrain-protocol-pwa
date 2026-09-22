import { sawSample, brownState, brownSample } from './signal.js';
class InstrumentProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [
    { name:'mode', defaultValue:0, automationRate:'k-rate' },
    { name:'rate', defaultValue:17.5, minValue:15, maxValue:20, automationRate:'k-rate' },
    { name:'am', defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate' },
    { name:'amDepth', defaultValue:.22, minValue:0, maxValue:1, automationRate:'k-rate' },
    { name:'amGain', defaultValue:1, minValue:0, maxValue:1, automationRate:'k-rate' },
    { name:'headroom', defaultValue:1, minValue:0, maxValue:1, automationRate:'k-rate' },
    { name:'amOrigin', defaultValue:0, automationRate:'k-rate' }
  ]; }
  constructor() { super(); this.noise=brownState(); this.sum=0; this.squares=0; this.count=0; this.am=0; }
  process(inputs, outputs, parameters) {
    const channels=outputs[0], mode=parameters.mode[0], rate=parameters.rate[0], fade=1-Math.exp(-1/(.025*sampleRate));
    for(let i=0;i<channels[0].length;i++) {
      let value=mode===1?sawSample(currentFrame+i,rate,sampleRate):mode===2?brownSample(this.noise,Math.random()*2-1,sampleRate):0;
      if(mode===3) {
        this.am += (parameters.am[0] - this.am) * fade;
        const modulation = this.am * parameters.amDepth[0] * Math.cos(2*Math.PI*16*((currentFrame+i)/sampleRate-parameters.amOrigin[0]));
        const correction = parameters.headroom[0] * (1 + this.am * (parameters.amGain[0] - 1));
        for(let channel=0;channel<channels.length;channel++) {
          const dry = inputs[0]?.[channel]?.[i]??inputs[0]?.[0]?.[i]??0;
          const band = inputs[1]?.[channel]?.[i]??inputs[1]?.[0]?.[i]??0;
          channels[channel][i]=(dry+modulation*band)*correction;
        }
        value=(channels[0][i]+channels[1][i])*.5;
      } else for(const channel of channels) channel[i]=value;
      if(mode===2 || mode===3) {
        this.sum+=value; this.squares+=(channels[0][i]**2+channels[1][i]**2)*.5; this.count++;
        if(this.count>=Math.round(sampleRate/60)) {
          // Music displays its measured stereo RMS envelope, not invented noise.
          this.port.postMessage({mean:mode===3?Math.sqrt(this.squares/this.count):this.sum/this.count,time:(currentFrame+i)/sampleRate});
          this.sum=0; this.squares=0; this.count=0;
        }
      }
    }
    return true;
  }
}
registerProcessor('instrument', InstrumentProcessor);
