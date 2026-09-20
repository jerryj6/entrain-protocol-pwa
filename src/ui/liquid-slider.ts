const vertex = `attribute vec2 a_position; varying vec2 uv; void main(){uv=a_position*.5+.5;gl_Position=vec4(a_position,0.,1.);}`;
const fragment = `precision highp float;
varying vec2 uv; uniform vec2 size; uniform float position; uniform float press; uniform float dark; uniform vec3 accent;
float rounded(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec3 scene(vec2 p){
  vec3 bg=mix(vec3(.925,.933,.918),vec3(.078,.090,.078),dark);
  float railDistance=length(vec2(max(abs(p.x)-(size.x*.5-32.),0.),p.y));
  float track=1.-smoothstep(2.0,3.0,railDistance);
  vec3 rail=mix(vec3(.75,.78,.73),vec3(.23,.27,.21),dark);
  vec3 fill=mix(rail,accent,1.-smoothstep(position-1.,position+1.,p.x));
  return mix(bg,fill,track);
}
void main(){
  vec2 p=(uv-.5)*size;
  vec2 halfSize=mix(vec2(24.,16.),vec2(30.,20.),press);
  vec2 local=p-vec2(position,0.);
  float d=rounded(local,halfSize,halfSize.y);
  vec3 col=scene(p);
  float shadow=exp(-max(rounded(local-vec2(0.,-3.),halfSize,halfSize.y),0.)*.22)*(1.-smoothstep(0.,1.,-d));
  col*=1.-shadow*mix(.12,.22,dark);
  float glow=exp(-max(d,0.)*.09)*press*.07;
  col+=glow;
  if(d<1.){
    float inside=max(-d,0.); float bevel=1.-smoothstep(0.,11.,inside);
    float e=.5;
    vec2 normal=vec2(rounded(local+vec2(e,0.),halfSize,halfSize.y)-rounded(local-vec2(e,0.),halfSize,halfSize.y),rounded(local+vec2(0.,e),halfSize,halfSize.y)-rounded(local-vec2(0.,e),halfSize,halfSize.y));
    vec2 refracted=p-normal*bevel*4.5-local*.045;
    vec3 glass=scene(refracted);
    glass=mix(glass,mix(vec3(1.),vec3(.42,.46,.43),dark),mix(.23,.2,dark));
    float rim=1.-smoothstep(.4,1.5,inside);
    float top=clamp(.5+normal.y*.5,0.,1.);
    glass+=vec3(rim*(.12+.38*top))*(1.-dark*.55);
    float highlight=pow(max(0.,dot(normalize(vec3(normal*.5,1.)),normalize(vec3(-.4,.7,1.)))),26.);
    glass+=highlight*.07;
    col=mix(col,glass,1.-smoothstep(-.7,.7,d));
  }
  gl_FragColor=vec4(col,1.);
}`;

export class LiquidSlider {
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private fraction = .5;
  private pressed = 0;
  private width = 1;
  private height = 64;
  private target = .5;
  private dragging = false;
  private dirty = true;
  private appearance = '';
  private dark = matchMedia('(prefers-color-scheme: dark)');
  constructor(private canvas: HTMLCanvasElement, private root: HTMLElement) {
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      delete root.dataset.glassSlider;
      this.gl = null; this.program = null;
    });
    canvas.addEventListener('webglcontextrestored', () => { this.initialize(); this.resize(); });
    this.initialize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }
  private initialize(): void {
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl || gl.isContextLost()) return;
    const compile = (type: number, source: string): WebGLShader => {
      const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(shader); gl.deleteShader(shader);
        throw new Error(error ?? 'Glass shader failed');
      }
      return shader;
    };
    try {
      const program = gl.createProgram()!;
      const vertexShader = compile(gl.VERTEX_SHADER, vertex), fragmentShader = compile(gl.FRAGMENT_SHADER, fragment);
      gl.attachShader(program, vertexShader); gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      gl.deleteShader(vertexShader); gl.deleteShader(fragmentShader);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); throw new Error('Glass could not link'); }
      gl.useProgram(program);
      const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      const attribute = gl.getAttribLocation(program, 'a_position'); gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
      this.gl = gl; this.program = program;
      this.dirty = true;
      this.uniforms = Object.fromEntries(['size', 'position', 'press', 'dark', 'accent'].map(name => [name, gl.getUniformLocation(program, name)]));
      this.root.dataset.glassSlider = 'true';
    } catch (error) {
      this.gl = null; this.program = null;
      delete this.root.dataset.glassSlider;
      console.warn('Glass slider is using its native fallback.', error);
    }
  }
  private resize(): void {
    const rect = this.canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio, 3);
    this.width = rect.width; this.height = rect.height;
    const width = Math.max(1, Math.round(rect.width * ratio)), height = Math.max(1, Math.round(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width; this.canvas.height = height; this.dirty = true;
    }
  }
  update(input: HTMLInputElement, dragging: boolean): void {
    this.target = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
    this.dragging = dragging;
  }
  draw(dt: number, color: number[]): void {
    const moving = Math.abs(this.target - this.fraction) > .00005 || Math.abs(Number(this.dragging) - this.pressed) > .0005;
    this.fraction += (this.target - this.fraction) * (1 - Math.exp(-dt / (this.dragging ? 12 : 65)));
    this.pressed += ((this.dragging ? 1 : 0) - this.pressed) * (1 - Math.exp(-dt / 80));
    if (!this.gl || !this.program || !this.width || this.gl.isContextLost()) return;
    const appearance = this.dark.matches + ':' + color.join(',');
    if (!moving && !this.dirty && this.appearance === appearance) return;
    this.dirty = false; this.appearance = appearance;
    const gl = this.gl, program = this.program;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.useProgram(program);
    gl.uniform2f(this.uniforms.size!, this.width, this.height);
    gl.uniform1f(this.uniforms.position!, (this.fraction - .5) * (this.width - 64));
    gl.uniform1f(this.uniforms.press!, this.pressed);
    gl.uniform1f(this.uniforms.dark!, Number(this.dark.matches));
    gl.uniform3f(this.uniforms.accent!, color[0]!, color[1]!, color[2]!);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
