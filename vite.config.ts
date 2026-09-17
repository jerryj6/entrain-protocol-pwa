import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'liquid-glass-shader-portability',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@ybouane/liquidglass/dist/')) return;
      // GLSL leaves reversed smoothstep edges and negative pow bases undefined.
      // Keep the upstream material while avoiding black/NaN pixels on Apple GPUs.
      return code
        .replace('smoothstep(maxD * 0.35, 0.0, inside)', '(1.0 - smoothstep(0.0, maxD * 0.35, inside))')
        .replace('smoothstep(5.0, 0.0, -sdf)', '(1.0 - smoothstep(0.0, 5.0, -sdf))')
        .replace('pow(1.0 - abs(N.z), 4.0)', 'pow(max(0.0, 1.0 - abs(N.z)), 4.0)');
    },
  }],
});
