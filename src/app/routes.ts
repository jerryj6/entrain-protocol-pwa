export type Route =
  | 'home'
  | 'original-setup'
  | 'original-preflight'
  | 'original-session'
  | 'original-complete'
  | 'focus'
  | 'lab'
  | 'lab-omission'
  | 'history'
  | 'research'
  | 'settings';

const routes: Readonly<Record<string, Route>> = {
  '/': 'home',
  '/original': 'original-setup',
  '/original/preflight': 'original-preflight',
  '/original/session': 'original-session',
  '/original/complete': 'original-complete',
  '/focus': 'focus',
  // Legacy links land on the focused product surface; the retired test lab
  // is intentionally no longer reachable as a visible mode.
  '/lab': 'focus',
  '/lab/omission': 'focus',
  '/history': 'history',
  '/timeline': 'history',
  '/research': 'history',
  '/settings': 'settings'
};

export function currentRoute(): Route {
  const raw = location.hash.slice(1).split('?')[0] || '/';
  return routes[raw] ?? 'home';
}

export function navigate(path: string): void {
  if (location.hash === `#${path}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = path;
}
