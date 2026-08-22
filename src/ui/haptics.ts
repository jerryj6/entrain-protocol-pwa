export function haptic(pattern: number | number[] = 8): void {
  const vibrate = navigator.vibrate;
  if (typeof vibrate !== 'function') return;
  try {
    vibrate.call(navigator, typeof pattern === 'number' ? [pattern] : pattern);
  } catch {
    // Web Vibration is not exposed by every browser, notably iOS Safari.
  }
}
