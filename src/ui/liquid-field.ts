type LiquidTone = 'entrain' | 'focus';

interface MountedLiquidField {
  destroy(): void;
}

let mountedFields: MountedLiquidField[] = [];

const vertexSource = `
  attribute vec2 a_position;
  varying vec2 v_uv;

  void main() {
    v_uv = (a_position + 1.0) * 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const fragmentSource = `
  precision mediump float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec3 u_tint;
  varying vec2 v_uv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float field(vec2 p, float t) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 3; i += 1) {
      value += noise(p + vec2(t * 0.12, -t * 0.08)) * amplitude;
      p = p * 2.02 + vec2(7.0, 11.0);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0);
    float t = u_time;
    float broad = field(p * 2.1 + vec2(0.0, 0.2), t);
    float detail = field(p * 4.4 - vec2(0.4, 0.1), t * 0.8);
    float ribbon = 0.5 + 0.5 * sin((p.x * 3.4 + broad * 2.3) + sin(p.y * 4.0 + t * 0.35));
    float edge = smoothstep(0.78, 0.16, length(p * vec2(0.8, 1.22)));
    vec3 base = mix(vec3(0.018, 0.024, 0.035), u_tint, 0.18 + broad * 0.32);
    base += vec3(0.16, 0.18, 0.2) * detail * 0.22;
    base += u_tint * ribbon * 0.08;
    float alpha = (0.10 + broad * 0.16 + ribbon * 0.035) * edge;
    gl_FragColor = vec4(base, alpha);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function toneColor(tone: LiquidTone): [number, number, number] {
  return tone === 'focus' ? [0.72, 0.56, 1.0] : [0.72, 0.98, 0.36];
}

function createLiquidField(canvas: HTMLCanvasElement, tone: LiquidTone): MountedLiquidField | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    powerPreference: 'low-power'
  });
  if (!gl) return null;
  const program = createProgram(gl);
  if (!program) return null;
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'a_position');
  const resolution = gl.getUniformLocation(program, 'u_resolution');
  const time = gl.getUniformLocation(program, 'u_time');
  const tint = gl.getUniformLocation(program, 'u_tint');
  const [red, green, blue] = toneColor(tone);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const deterministic = navigator.webdriver;
  let frame = 0;
  let lastDrawAt = 0;
  let startedAt = performance.now();

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.35);
    const width = Math.max(1, Math.round(rect.width * pixelRatio));
    const height = Math.max(1, Math.round(rect.height * pixelRatio));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  };

  const draw = (now: number): void => {
    if (lastDrawAt !== 0 && now - lastDrawAt < 1000 / 30) {
      if (!deterministic && !reduceMotion.matches && document.visibilityState === 'visible') frame = requestAnimationFrame(draw);
      return;
    }
    lastDrawAt = now;
    resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    gl.uniform1f(time, deterministic || reduceMotion.matches ? 0 : (now - startedAt) / 1000);
    gl.uniform3f(tint, red, green, blue);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (!deterministic && !reduceMotion.matches && document.visibilityState === 'visible') frame = requestAnimationFrame(draw);
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible' && !deterministic && !reduceMotion.matches && frame === 0) {
      startedAt = performance.now();
      frame = requestAnimationFrame(draw);
    }
    if (document.visibilityState !== 'visible' && frame !== 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  resize();
  draw(performance.now());

  return {
    destroy(): void {
      if (frame !== 0) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}

export function mountLiquidFields(root: ParentNode): void {
  mountedFields.forEach(field => field.destroy());
  mountedFields = [];
  root.querySelectorAll<HTMLCanvasElement>('[data-liquid-canvas]').forEach(canvas => {
    const tone = canvas.dataset.liquidTone === 'focus' ? 'focus' : 'entrain';
    const field = createLiquidField(canvas, tone);
    if (field) mountedFields.push(field);
  });
}
