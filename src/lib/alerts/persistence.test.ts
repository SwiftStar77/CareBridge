import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadAlertsPreference,
  saveAlertsPreference,
  clearAlertsPreferences,
} from './persistence';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('Browser Alerts Persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to false when no preference is stored', () => {
    expect(loadAlertsPreference('user-1')).toBe(false);
  });

  it('persists enabled state across reloads until explicitly disabled', () => {
    saveAlertsPreference(true, 'user-1');
    expect(loadAlertsPreference('user-1')).toBe(true);

    // Different user remains false
    expect(loadAlertsPreference('user-2')).toBe(false);

    // Explicitly disabling turns it off
    saveAlertsPreference(false, 'user-1');
    expect(loadAlertsPreference('user-1')).toBe(false);
  });

  it('clears all persisted alert preferences on sign-out', () => {
    saveAlertsPreference(true, 'user-1');
    saveAlertsPreference(true, 'user-2');
    clearAlertsPreferences();
    expect(loadAlertsPreference('user-1')).toBe(false);
    expect(loadAlertsPreference('user-2')).toBe(false);
  });
});
