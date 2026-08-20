export type WakeLockStatus = 'unsupported' | 'idle' | 'active' | 'denied' | 'released';

type Sentinel = WakeLockSentinel;

export class WakeLockController {
  private sentinel: Sentinel | null = null;
  private desired = false;
  private status: WakeLockStatus = 'idle';

  constructor(private readonly onStatus: (status: WakeLockStatus) => void) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.desired && !this.sentinel) void this.request();
    });
  }

  async request(): Promise<WakeLockStatus> {
    this.desired = true;
    if (!('wakeLock' in navigator)) return this.setStatus('unsupported');
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
        this.setStatus('released');
      }, { once: true });
      return this.setStatus('active');
    } catch {
      this.sentinel = null;
      return this.setStatus('denied');
    }
  }

  async release(): Promise<void> {
    this.desired = false;
    if (this.sentinel) await this.sentinel.release();
    this.sentinel = null;
    this.setStatus('released');
  }

  current(): WakeLockStatus { return this.status; }

  private setStatus(status: WakeLockStatus): WakeLockStatus {
    this.status = status;
    this.onStatus(status);
    return status;
  }
}
