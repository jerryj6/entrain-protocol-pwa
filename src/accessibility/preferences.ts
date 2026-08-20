export interface UiPreferences {
  readonly appearance: 'system' | 'dark' | 'light';
  readonly highContrast: boolean;
  readonly reducedTransparency: boolean;
}

const KEY = 'entrain-ui-preferences-v1';
const DEFAULTS: UiPreferences = { appearance: 'system', highContrast: false, reducedTransparency: false };

export function readPreferences(): UiPreferences {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<UiPreferences>;
    return {
      appearance: parsed.appearance === 'dark' || parsed.appearance === 'light' ? parsed.appearance : 'system',
      highContrast: Boolean(parsed.highContrast),
      reducedTransparency: Boolean(parsed.reducedTransparency)
    };
  } catch {
    return DEFAULTS;
  }
}

export function savePreferences(preferences: UiPreferences): void {
  localStorage.setItem(KEY, JSON.stringify(preferences));
  applyPreferences(preferences);
}

export function applyPreferences(preferences: UiPreferences): void {
  const root = document.documentElement;
  root.dataset.appearance = preferences.appearance;
  root.dataset.contrast = preferences.highContrast ? 'high' : 'normal';
  root.dataset.transparency = preferences.reducedTransparency ? 'reduced' : 'normal';
}
