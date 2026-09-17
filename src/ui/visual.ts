import { LiquidGlass } from '@ybouane/liquidglass';
import { brownSample, brownState } from '../../public/audio/signal.js';
import { sawtoothPath } from './sawtooth-path.js';
import type { AudioEngine, Mode } from '../audio/engine.js';
export class InstrumentVisual {
  mode: Mode = 'entrain';
  rate = 17.5;
  visible = true;
  private glass: LiquidGlass | null = null;
  private navGlass: LiquidGlass | null = null;
  private navBackground: HTMLCanvasElement;
  private background: HTMLCanvasElement;
  private noise: HTMLCanvasElement;
  private trace: SVGPathElement;
  private values = new Float32Array(480);
  private cursor = 0;
  private previewState = brownState();
  private lastSample = 0;
  private lastFrame = 0;
  private lastGlass = 0;
  private lastLive = 0;
  private live = false;
  private dark = matchMedia('(prefers-color-scheme: dark)');
  constructor(private root: HTMLElement, private engine: AudioEngine) {
    this.background = root.querySelector('.glass-background')!;
    this.noise = root.querySelector('#noise-trace')!;
    this.trace = root.querySelector('#saw-path')!;
    for(let block=0;block<480;block++){
      let sum=0;
      for(let i=0;i<800;i++)sum+=brownSample(this.previewState,Math.random()*2-1,48000);
      this.push(sum/800);
    }
    const nav=root.closest('.app-frame')!.querySelector<HTMLElement>('.nav-material')!;
    this.navBackground=nav.querySelector<HTMLCanvasElement>('canvas')!;
    this.navBackground.width=780;this.navBackground.height=116;
    void LiquidGlass.init({root:nav,glassElements:[nav.querySelector<HTMLElement>('.tab-selection')!],defaults:{
      blurAmount:0,refraction:.6,chromAberration:.02,cornerRadius:24,zRadius:14,shadowOpacity:0,shadowSpread:0,fresnel:.5
    }}).then(glass=>{this.navGlass=glass;}).catch(()=>{});
    engine.onSample = value => {
      if (!this.live) { this.values.fill(0); this.cursor = 0; this.live = true; }
      this.push(value);
      this.lastLive = performance.now();
    };
    new ResizeObserver(() => this.resize()).observe(root);
    this.resize();
    void LiquidGlass.init({root:root.querySelector<HTMLElement>('.glass-root')!, glassElements:[root.querySelector<HTMLElement>('.glass-plane')!], defaults:{
      blurAmount:0, refraction:.65, chromAberration:.025, cornerRadius:28, zRadius:18,
      shadowOpacity:0, shadowSpread:0, fresnel:.65, edgeHighlight:.06
    }}).then(glass => { this.glass=glass; }).catch(() => {});
    requestAnimationFrame(this.draw);
  }
  private resize(): void {
    const ratio=Math.min(devicePixelRatio,2), rect=this.root.getBoundingClientRect();
    for(const canvas of [this.background,this.noise]) {
      canvas.width=Math.max(1,Math.round(rect.width*ratio)); canvas.height=Math.max(1,Math.round(rect.height*ratio));
    }
    this.lastGlass=0;
  }
  private push(value: number): void { this.values[this.cursor]=value; this.cursor=(this.cursor+1)%this.values.length; }
  private draw = (time: number): void => {
    requestAnimationFrame(this.draw);
    if(!this.visible || time-this.lastFrame<15) return;
    this.lastFrame=time;
    if(time-this.lastGlass>100) {
      this.lastGlass=time;
      const ctx=this.background.getContext('2d')!, w=this.background.width,h=this.background.height;
      ctx.fillStyle=this.dark.matches?'#141714':'#eceeea'; ctx.fillRect(0,0,w,h);
      const x=w*(.4+Math.sin(time*.00013)*.28),y=h*.5;
      const gradient=ctx.createRadialGradient(x,y,0,x,y,w*.75);
      gradient.addColorStop(0,this.mode==='focus'?(this.dark.matches?'#4b355e':'#ded2e8'):(this.dark.matches?'#354225':'#d3dfb5'));
      gradient.addColorStop(1,this.dark.matches?'#141714':'#eceeea');
      ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h); this.glass?.markChanged(this.background);
      const navCtx=this.navBackground.getContext('2d')!;
      navCtx.drawImage(this.background,0,0,this.navBackground.width,this.navBackground.height);
      this.navGlass?.markChanged(this.navBackground);
    }
    if(this.mode==='entrain') {
      // Idle preview advances slowly for readability; it is not playback.
      this.trace.setAttribute('d',sawtoothPath(this.rate,(time*.00012)%1));
      return;
    }
    const playing=this.engine.mode==='focus';
    if(!playing) {
      if(this.live){this.live=false;this.values.fill(0);}
      if(time-this.lastSample>1000/60){
        this.lastSample=time;
        let sum=0;
        for(let i=0;i<800;i++)sum+=brownSample(this.previewState,Math.random()*2-1,48000);
        this.push(sum/800);
      }
    }
    const ctx=this.noise.getContext('2d')!,w=this.noise.width,h=this.noise.height;
    ctx.clearRect(0,0,w,h);ctx.strokeStyle=this.dark.matches?'#b69bd0':'#8a6ba2';ctx.lineWidth=1.6*Math.min(devicePixelRatio,2);ctx.beginPath();
    const shift=Math.min(1,Math.max(0,(time-(playing?this.lastLive:this.lastSample))/(1000/60)));
    // Eight seconds of block means from the live worklet, not a fabricated waveform.
    for(let i=0;i<this.values.length-1;i++){
      const a=this.values[(this.cursor+i)%480]!,b=this.values[(this.cursor+i+1)%480]!;
      const x=i*w/478,y=h*.5-(a+(b-a)*shift)*h*.85;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
  };
}
