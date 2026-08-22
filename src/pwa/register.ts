export interface UpdateController {
  readonly supported: boolean;
  applyWhenSafe(activeSession: boolean): Promise<'none' | 'deferred' | 'applied'>;
  markSessionEnded(): Promise<void>;
}

export async function registerPwa(onUpdate: () => void): Promise<UpdateController> {
  if (!('serviceWorker' in navigator)) {
    return { supported: false, async applyWhenSafe() { return 'none'; }, async markSessionEnded() {} };
  }
  const registration = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none'
  });
  let waiting: ServiceWorker | null = registration.waiting;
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
  const checkForUpdate = async (): Promise<void> => {
    try {
      await registration.update();
      capture();
    } catch {
      // Offline launches continue using the last known shell and retry on the
      // next foreground/online transition.
    }
  };
  window.addEventListener('online', () => { void checkForUpdate(); });
  window.addEventListener('pageshow', () => { void checkForUpdate(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });
  capture();
  await checkForUpdate();

  const activateWaiting = (): boolean => {
    if (!waiting) return false;
    reloadOnControllerChange = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  };

  return {
    supported: true,
    async applyWhenSafe(activeSession: boolean) {
      capture();
      if (!waiting) return 'none';
      if (activeSession) return 'deferred';
      activateWaiting();
      return 'applied';
    },
    async markSessionEnded() {
      // A worker may finish installing while audio is active, after the
      // earlier applyWhenSafe(true) call. Apply any waiting worker now that
      // the session boundary has ended.
      if (waiting) {
        activateWaiting();
      }
    }
  };
}
