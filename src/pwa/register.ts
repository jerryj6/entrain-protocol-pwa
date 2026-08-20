export interface UpdateController {
  readonly supported: boolean;
  applyWhenSafe(activeSession: boolean): Promise<'none' | 'deferred' | 'applied'>;
  markSessionEnded(): Promise<void>;
}

export async function registerPwa(onUpdate: () => void): Promise<UpdateController> {
  if (!('serviceWorker' in navigator)) {
    return { supported: false, async applyWhenSafe() { return 'none'; }, async markSessionEnded() {} };
  }
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  let waiting: ServiceWorker | null = registration.waiting;
  let deferred = false;
  let reloadOnControllerChange = false;
  const capture = (): void => {
    waiting = registration.waiting;
    if (waiting) onUpdate();
  };
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) capture();
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadOnControllerChange) location.reload();
  });
  capture();

  return {
    supported: true,
    async applyWhenSafe(activeSession: boolean) {
      capture();
      if (!waiting) return 'none';
      if (activeSession) {
        deferred = true;
        return 'deferred';
      }
      reloadOnControllerChange = true;
      waiting.postMessage({ type: 'SKIP_WAITING' });
      deferred = false;
      return 'applied';
    },
    async markSessionEnded() {
      if (deferred && waiting) {
        deferred = false;
        onUpdate();
      }
    }
  };
}
