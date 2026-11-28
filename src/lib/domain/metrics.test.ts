import { describe, it, expect } from 'vitest';
import {
  calculateAdherenceRate,
  determineImprovementStatus,
  DoseRecord,
  CheckinRecord,
} from './metrics';

describe('Domain: Adherence & Improvement Metrics', () => {
  it('calculates adherence percentage accurately', () => {
    const today = new Date().toISOString();
    const doses: DoseRecord[] = [
      { scheduled_for: today, status: 'TAKEN' },
      { scheduled_for: today, status: 'TAKEN' },
      { scheduled_for: today, status: 'MISSED' },
      { scheduled_for: today, status: 'SNOOZED' },
    ];

    const stats = calculateAdherenceRate(doses, 7);
    expect(stats.totalScheduled).toBe(4);
    expect(stats.takenCount).toBe(2);
    expect(stats.missedCount).toBe(1);
    expect(stats.snoozedCount).toBe(1);
    expect(stats.adherencePercentage).toBe(50);
  });

  it('returns 100% adherence when no doses scheduled', () => {
    const stats = calculateAdherenceRate([], 7);
    expect(stats.adherencePercentage).toBe(100);
    expect(stats.totalScheduled).toBe(0);
  });

  it('determines Improving status when severity drops by >= 2', () => {
    const checkins: CheckinRecord[] = [
      { checkin_date: '2026-11-20', severity_score: 7, energy_score: 4 },
      { checkin_date: '2026-11-21', severity_score: 6, energy_score: 5 },
      { checkin_date: '2026-11-22', severity_score: 4, energy_score: 7 },
    ];

    const result = determineImprovementStatus(checkins, 0);
    expect(result.status).toBe('Improving');
    expect(result.severityDelta).toBe(-3);
  });

  it('determines Needs Attention status when missed doses >= 3', () => {
    const checkins: CheckinRecord[] = [
      { checkin_date: '2026-11-20', severity_score: 3, energy_score: 8 },
      { checkin_date: '2026-11-21', severity_score: 3, energy_score: 8 },
    ];

    const result = determineImprovementStatus(checkins, 3);
    expect(result.status).toBe('Needs Attention');
  });

  it('determines Needs Attention status when severity jumps by >= 2', () => {
    const checkins: CheckinRecord[] = [
      { checkin_date: '2026-11-20', severity_score: 3, energy_score: 7 },
      { checkin_date: '2026-11-21', severity_score: 6, energy_score: 4 },
    ];

    const result = determineImprovementStatus(checkins, 0);
    expect(result.status).toBe('Needs Attention');
    expect(result.severityDelta).toBe(3);
  });

  it('determines Stable status when fluctuations are minor', () => {
    const checkins: CheckinRecord[] = [
      { checkin_date: '2026-11-20', severity_score: 4, energy_score: 6 },
      { checkin_date: '2026-11-21', severity_score: 5, energy_score: 6 },
    ];

    const result = determineImprovementStatus(checkins, 0);
    expect(result.status).toBe('Stable');
  });
});
