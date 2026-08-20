export type IconName = 'wave' | 'lab' | 'history' | 'book' | 'settings' | 'back' | 'check' | 'offline' | 'lock' | 'download' | 'trash' | 'info';

const paths: Readonly<Record<IconName, string>> = {
  wave: '<path d="M3 12h2l2-7 4 14 3-11 3 8 2-4h2"/>',
  lab: '<path d="M9 3h6M10 3v5l-5 9a3 3 0 0 0 3 4h8a3 3 0 0 0 3-4l-5-9V3M8 15h8"/>',
  history: '<path d="M4 4v6h6M5.2 9A8 8 0 1 1 6 16M12 7v5l3 2"/>',
  book: '<path d="M4 5a3 3 0 0 1 3-2h5v17H7a3 3 0 0 0-3 2V5Zm16 0a3 3 0 0 0-3-2h-5v17h5a3 3 0 0 1 3 2V5Z"/>',
  settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  offline: '<path d="M2 8c5-5 15-5 20 0M5 12c3.5-3.5 10.5-3.5 14 0M9 16c1.7-1.7 4.3-1.7 6 0M3 3l18 18"/>',
  lock: '<path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5V10Z"/>',
  download: '<path d="M12 3v12m0 0 5-5m-5 5-5-5M4 19h16"/>',
  trash: '<path d="M4 7h16M9 3h6l1 4H8l1-4Zm-3 4 1 14h10l1-14M10 11v6m4-6v6"/>',
  info: '<path d="M12 8h.01M11 12h1v5h1M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"/>'
};

export function icon(name: IconName, label = ''): string {
  const aria = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${aria}>${paths[name]}</svg>`;
}
