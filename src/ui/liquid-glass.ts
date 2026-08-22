import { LiquidGlass } from '@ybouane/liquidglass';

interface MountedLiquidGlass {
  destroy(): void;
}

let mountedGlass: MountedLiquidGlass[] = [];
let mountGeneration = 0;

export function mountLiquidGlass(root: ParentNode): void {
  mountGeneration += 1;
  const generation = mountGeneration;
  mountedGlass.forEach(instance => instance.destroy());
  mountedGlass = [];

  root.querySelectorAll<HTMLElement>('.liquid-stage').forEach(stage => {
    const plane = stage.querySelector<HTMLElement>('.glass-plane');
    if (!plane) return;
    plane.classList.add('liquid-glass-host');

    void LiquidGlass.init({
      root: stage,
      glassElements: [plane],
      defaults: {
        blurAmount: 0.18,
        refraction: 0.42,
        chromAberration: 0.035,
        cornerRadius: 18
      }
    }).then(instance => {
      if (generation !== mountGeneration || !stage.isConnected) {
        instance.destroy();
        return;
      }
      mountedGlass.push(instance);
    }).catch(error => {
      console.warn('[ENTRAIN] liquid glass unavailable', error);
    });
  });
}
