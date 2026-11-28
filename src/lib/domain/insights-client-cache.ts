/**
 * Client-side persistence for Gemini Condition/Recovery Insights
 * Keyed by patientId + checkinFingerprint so generated insights stay visible
 * across tab switches and page reloads until a new check-in is logged.
 */

const INSIGHTS_KEY_PREFIX = 'carebridge_insights_cache_';

interface CachedInsightsEntry {
  checkinFingerprint: string;
  insights: any;
  savedAt: string;
}

export function loadClientInsightsCache(
  patientId: string,
  currentFingerprint: string
): { insights: any; isUpToDate: boolean } | null {
  if (typeof window === 'undefined' || !patientId) return null;
  const key = `${INSIGHTS_KEY_PREFIX}${patientId}`;
  try {
    const raw =
      window.localStorage?.getItem(key) ?? window.sessionStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedInsightsEntry;
    if (!parsed || !parsed.insights) return null;
    const isUpToDate = parsed.checkinFingerprint === currentFingerprint;
    return { insights: parsed.insights, isUpToDate };
  } catch {
    return null;
  }
}

export function saveClientInsightsCache(
  patientId: string,
  checkinFingerprint: string,
  insights: any
): void {
  if (typeof window === 'undefined' || !patientId || !insights) return;
  const key = `${INSIGHTS_KEY_PREFIX}${patientId}`;
  const payload: CachedInsightsEntry = {
    checkinFingerprint,
    insights,
    savedAt: new Date().toISOString(),
  };
  try {
    const str = JSON.stringify(payload);
    window.localStorage?.setItem(key, str);
    window.sessionStorage?.setItem(key, str);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearClientInsightsCache(): void {
  if (typeof window === 'undefined') return;
  const clearFrom = (storage?: Storage) => {
    if (!storage) return;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(INSIGHTS_KEY_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => storage.removeItem(k));
  };
  try {
    clearFrom(window.localStorage);
    clearFrom(window.sessionStorage);
  } catch {
    // Ignore storage errors
  }
}
