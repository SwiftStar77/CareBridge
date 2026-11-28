import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadClientInsightsCache,
  saveClientInsightsCache,
  clearClientInsightsCache,
} from './insights-client-cache';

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

const PATIENT_ID = 'patient-abc-123';
const FINGERPRINT = 'checkin-id-1:3:2026-11-28T12:00:00Z';
const SAMPLE_INSIGHTS = {
  condition_recovery_summary: 'Improving steadily.',
  adherence_impact_notes: 'High adherence.',
  clinician_questions: ['What is current BP target?'],
};

describe('Client-side Insights Cache', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns null when nothing is cached', () => {
    expect(loadClientInsightsCache(PATIENT_ID, FINGERPRINT)).toBeNull();
  });

  it('saves and loads insights with isUpToDate=true when fingerprints match', () => {
    saveClientInsightsCache(PATIENT_ID, FINGERPRINT, SAMPLE_INSIGHTS);
    const hit = loadClientInsightsCache(PATIENT_ID, FINGERPRINT);
    expect(hit).not.toBeNull();
    expect(hit!.insights).toEqual(SAMPLE_INSIGHTS);
    expect(hit!.isUpToDate).toBe(true);
  });

  it('returns isUpToDate=false when fingerprint has changed (new check-in logged)', () => {
    saveClientInsightsCache(PATIENT_ID, FINGERPRINT, SAMPLE_INSIGHTS);
    const NEW_FINGERPRINT = 'checkin-id-2:4:2026-11-29T12:00:00Z';
    const hit = loadClientInsightsCache(PATIENT_ID, NEW_FINGERPRINT);
    expect(hit).not.toBeNull();
    expect(hit!.isUpToDate).toBe(false);
    // But insights are still returned so they can be displayed as stale
    expect(hit!.insights).toEqual(SAMPLE_INSIGHTS);
  });

  it('clearClientInsightsCache removes all entries for all patients', () => {
    saveClientInsightsCache('patient-1', FINGERPRINT, SAMPLE_INSIGHTS);
    saveClientInsightsCache('patient-2', FINGERPRINT, SAMPLE_INSIGHTS);
    clearClientInsightsCache();
    expect(loadClientInsightsCache('patient-1', FINGERPRINT)).toBeNull();
    expect(loadClientInsightsCache('patient-2', FINGERPRINT)).toBeNull();
  });

  it('returns null for empty patientId', () => {
    expect(loadClientInsightsCache('', FINGERPRINT)).toBeNull();
  });

  it('overwrites stale cache when saveClientInsightsCache is called with new fingerprint', () => {
    saveClientInsightsCache(PATIENT_ID, FINGERPRINT, SAMPLE_INSIGHTS);
    const NEW_FP = 'new-fp:5:2026-12-01T00:00:00Z';
    const NEW_INSIGHTS = { ...SAMPLE_INSIGHTS, condition_recovery_summary: 'Fully recovered.' };
    saveClientInsightsCache(PATIENT_ID, NEW_FP, NEW_INSIGHTS);
    const hit = loadClientInsightsCache(PATIENT_ID, NEW_FP);
    expect(hit!.isUpToDate).toBe(true);
    expect(hit!.insights.condition_recovery_summary).toBe('Fully recovered.');
  });
});
