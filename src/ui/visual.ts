import { LiquidGlass } from '@ybouane/liquidglass';
import { brownSample, brownState } from '../../public/audio/signal.js';
import { sawtoothPath } from './sawtooth-path.js';
import type { AudioEngine, Mode } from '../audio/engine.js';
const TRACE_POINTS = 480;
const SAMPLE_INTERVAL_MS = 1000 / 60;
const TRACE_DURATION_SECONDS = (TRACE_POINTS - 2) / 60;
// Display emphasis only: audio gain remains unchanged in the engine.
const VISUAL_LEVELS = [.35, 1, 2.4];
export class InstrumentVisual {
  mode: Mode = 'entrain';
  rate = 17.5;
  level = 1;
  private displayGain = 1;
  visible = true;
  private glass: LiquidGlass | null = null;
  private navGlass: LiquidGlass | null = null;
  private controlsGlass: LiquidGlass | null = null;
  private controlsBackground: HTMLCanvasElement;
  private navBackground: HTMLCanvasElement;
  private background: HTMLCanvasElement;
  private noise: HTMLCanvasElement;
  private trace: SVGPathElement;
  private values = new Float32Array(TRACE_POINTS);
  private cursor = 0;
  private previewState = brownState();
  private lastSample = 0;
  private lastFrame = 0;
  private lastGlass = 0;
  private pending: number[] = [];
  private smoothed = 0;
  private thumbX: number | null = null;
  private thumbTarget = 0;
  private thumb: HTMLElement;
  private dark = matchMedia('(prefers-color-scheme: dark)');
  constructor(private root: HTMLElement, private engine: AudioEngine) {
    this.background = root.querySelector('.glass-background')!;
    this.noise = root.querySelector('#noise-trace')!;
    this.trace = root.querySelector('#saw-path')!;
    const controls=root.parentElement!.querySelector<HTMLElement>('.controls-material')!;
    this.thumb=controls.querySelector('.control-thumb')!;
    this.controlsBackground=controls.querySelector('canvas')!;
    this.controlsBackground.width=780;this.controlsBackground.height=360;
    void LiquidGlass.init({root:controls,glassElements:Array.from(controls.querySelectorAll<HTMLElement>('.control-lens')),defaults:{
      blurAmount:0,refraction:.8,chromAberration:.025,cornerRadius:28,zRadius:18,shadowOpacity:0,shadowSpread:0,fresnel:.7,edgeHighlight:.08
    }}).then(glass=>{this.controlsGlass=glass;}).catch(()=>{});
    for(let block=0;block<TRACE_POINTS;block++){
      let sum=0;
      for(let i=0;i<800;i++)sum+=brownSample(this.previewState,Math.random()*2-1,48000);
      this.smoothed+=(sum/800-this.smoothed)*.4;
      this.push(this.smoothed);
    }
    const nav=root.closest('.app-frame')!.querySelector<HTMLElement>('.nav-material')!;
    this.navBackground=nav.querySelector<HTMLCanvasElement>('canvas')!;
    this.navBackground.width=780;this.navBackground.height=116;
    void LiquidGlass.init({root:nav,glassElements:[nav.querySelector<HTMLElement>('.tab-selection')!],defaults:{
      blurAmount:0,refraction:.6,chromAberration:.02,cornerRadius:24,zRadius:14,shadowOpacity:0,shadowSpread:0,fresnel:.5
    }}).then(glass=>{this.navGlass=glass;}).catch(()=>{});
    engine.onSample = value => {
      this.pending.push(value);
      if(this.pending.length>12)this.pending.splice(0,this.pending.length-12);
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
    this.updateControls();
  }
  updateControls(): void {
    const controls=this.root.parentElement!.querySelector<HTMLElement>('.controls')!;
    const rect=controls.getBoundingClientRect();
    const input=controls.querySelector<HTMLInputElement>(this.mode==='focus'?'#focus-level':'#rate-slider')!;
    const slider=input.getBoundingClientRect(),button=controls.querySelector('#play')!.getBoundingClientRect();
    const fraction=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min));
    const thumb=controls.querySelector<HTMLElement>('.control-thumb')!,play=controls.querySelector<HTMLElement>('.control-play')!;
    this.thumbTarget=slider.left-rect.left+(slider.width-44)*fraction;
    if(this.thumbX===null)this.thumbX=this.thumbTarget;
    thumb.style.left='0';
    thumb.style.top=`${slider.top-rect.top+(slider.height-32)/2}px`;
    play.style.left=`${button.left-rect.left}px`;play.style.top=`${button.top-rect.top}px`;
    play.style.width=`${button.width}px`;play.style.height=`${button.height}px`;
    const ctx=this.controlsBackground.getContext('2d')!;
    if(rect.width>0 && rect.height>0){
      ctx.save();ctx.scale(this.controlsBackground.width/rect.width,this.controlsBackground.height/rect.height);
      ctx.fillStyle=this.dark.matches?'#141714':'#eceeea';ctx.fillRect(0,0,rect.width,rect.height);
      const start=slider.left-rect.left+22,end=slider.right-rect.left-22,y=slider.top-rect.top+slider.height/2;
      ctx.lineWidth=4;ctx.lineCap='round';ctx.strokeStyle=this.dark.matches?'#3b4435':'#c5cbc0';
      ctx.beginPath();ctx.moveTo(start,y);ctx.lineTo(end,y);ctx.stroke();
      ctx.strokeStyle=this.mode==='focus'?(this.dark.matches?'#b69bd0':'#8a6ba2'):(this.dark.matches?'#b4cd78':'#667c39');
      ctx.beginPath();ctx.moveTo(start,y);ctx.lineTo(this.thumbX+22,y);ctx.stroke();ctx.restore();
      this.controlsGlass?.markChanged(this.controlsBackground);
    }
  }
  private push(value: number): void { this.values[this.cursor]=value; this.cursor=(this.cursor+1)%this.values.length; }
  private draw = (time: number): void => {
    requestAnimationFrame(this.draw);
    if(!this.visible || time-this.lastFrame<15) return;
    const elapsedFrame=Math.min(250,time-this.lastFrame);
    this.lastFrame=time;
    if(this.thumbX!==null){
      const moving = Math.abs(this.thumbTarget-this.thumbX)>.05;
      this.thumbX+=(this.thumbTarget-this.thumbX)*(1-Math.exp(-elapsedFrame/55));
      this.thumb.style.translate=`${this.thumbX}px 0`;
      if(moving)this.updateControls();
    }
    this.displayGain+=(VISUAL_LEVELS[this.level]!-this.displayGain)*(1-Math.exp(-elapsedFrame/90));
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
      this.updateControls();
    }
    if(this.mode==='entrain') {
      // Both traces travel one viewport width per shared display duration.
      // This is an idle preview, not real-time playback of the 1-second signal.
      this.trace.setAttribute('d',sawtoothPath(this.rate,time / 1000 * this.rate / TRACE_DURATION_SECONDS));
      this.lastSample=time;
      return;
    }
    const playing=this.engine.mode==='focus' && this.engine.running;
    if(!playing)this.pending.length=0;
    const elapsed=time-this.lastSample;
    const steps=Math.min(12,Math.floor(elapsed/SAMPLE_INTERVAL_MS));
    for(let step=0;step<steps;step++){
      let next=this.smoothed;
      if(playing){
        next=this.pending.shift()??this.smoothed;
      }else{
        let sum=0;
        for(let i=0;i<800;i++)sum+=brownSample(this.previewState,Math.random()*2-1,48000);
        next=sum/800;
      }
      this.smoothed+=(next-this.smoothed)*.4;
      this.push(this.smoothed);
    }
    if(steps>0)this.lastSample=time-elapsed%SAMPLE_INTERVAL_MS;
    const ctx=this.noise.getContext('2d')!,w=this.noise.width,h=this.noise.height;
    ctx.clearRect(0,0,w,h);ctx.strokeStyle=this.dark.matches?'#b69bd0':'#8a6ba2';ctx.lineWidth=1.6*Math.min(devicePixelRatio,2);ctx.beginPath();
    const shift=Math.min(1,Math.max(0,(time-this.lastSample)/SAMPLE_INTERVAL_MS));
    // Retain history across transitions; new live samples replace the idle preview gradually.
    for(let i=0;i<this.values.length-1;i++){
      const a=this.values[(this.cursor+i)%TRACE_POINTS]!,b=this.values[(this.cursor+i+1)%TRACE_POINTS]!;
      // Emphasized amplitude display, with soft bounds rather than clipped peaks.
      const x=i*w/(TRACE_POINTS-2),y=h*.5-Math.tanh((a+(b-a)*shift)*.85*this.displayGain/.44)*h*.44;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
  };
}
