/**
 * Browser Alerts Preference Persistence
 * Persists the user's Browser Alerts enabled/disabled state across page reloads
 * and tab closes until the user explicitly turns it off or signs out.
 */

const KEY_PREFIX = 'carebridge_browser_alerts_';

export function getAlertsStorageKey(userId?: string): string {
  return `${KEY_PREFIX}${userId || 'default'}`;
}

export function loadAlertsPreference(userId?: string): boolean {
  if (typeof window === 'undefined') return false;
  const key = getAlertsStorageKey(userId);
  try {
    const localVal = window.localStorage?.getItem(key);
    if (localVal !== null) return localVal === 'true';
    const sessionVal = window.sessionStorage?.getItem(key);
    return sessionVal === 'true';
  } catch {
    return false;
  }
}

export function saveAlertsPreference(enabled: boolean, userId?: string): void {
  if (typeof window === 'undefined') return;
  const key = getAlertsStorageKey(userId);
  const val = enabled ? 'true' : 'false';
  try {
    window.localStorage?.setItem(key, val);
    window.sessionStorage?.setItem(key, val);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearAlertsPreferences(): void {
  if (typeof window === 'undefined') return;
  const clearFrom = (storage?: Storage) => {
    if (!storage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(KEY_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  };
  try {
    clearFrom(window.localStorage);
    clearFrom(window.sessionStorage);
  } catch {
    // Ignore storage errors
  }
}
