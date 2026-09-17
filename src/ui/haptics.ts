import { WebHaptics } from 'web-haptics';
const feedback = new WebHaptics();
let last = 0;
export function haptic(): void {
  if (performance.now() - last < 45) return;
  last = performance.now();
  void feedback.trigger('selection').catch(() => {});
}
