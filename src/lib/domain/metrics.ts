/**
 * Domain Logic: Deterministic Adherence & Condition Recovery Metrics
 */
import { getDateStrInTimeZone, getZonedDayStartIso } from './timezone';

export interface DoseRecord {
  scheduled_for: string; // ISO string
  status: 'TAKEN' | 'SNOOZED' | 'MISSED';
}

export interface CheckinRecord {
  checkin_date: string; // YYYY-MM-DD
  severity_score: number; // 1-10
  energy_score: number;   // 1-10
}

export type HealthStatus = 'Improving' | 'Stable' | 'Needs Attention';

/**
 * Calculate medication adherence percentage over a window of days
 */
export function calculateAdherenceRate(
  doses: DoseRecord[],
  windowDays: number = 7,
  timeZone?: string
): {
  adherencePercentage: number;
  totalScheduled: number;
  takenCount: number;
  missedCount: number;
  snoozedCount: number;
} {
  let cutoff: Date;
  if (timeZone) {
    const today = getDateStrInTimeZone(new Date(), timeZone);
    const [year, month, day] = today.split('-').map(Number);
    const cutoffDate = new Date(Date.UTC(year, month - 1, day - windowDays));
    cutoff = new Date(getZonedDayStartIso(cutoffDate.toISOString().slice(0, 10), timeZone));
  } else {
    cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - windowDays);
    cutoff.setHours(0, 0, 0, 0);
  }

  const windowDoses = doses.filter((d) => new Date(d.scheduled_for) >= cutoff);

  if (windowDoses.length === 0) {
    return {
      adherencePercentage: 100,
      totalScheduled: 0,
      takenCount: 0,
      missedCount: 0,
      snoozedCount: 0,
    };
  }

  let takenCount = 0;
  let missedCount = 0;
  let snoozedCount = 0;

  for (const dose of windowDoses) {
    if (dose.status === 'TAKEN') takenCount++;
    else if (dose.status === 'MISSED') missedCount++;
    else if (dose.status === 'SNOOZED') snoozedCount++;
  }

  const adherencePercentage = Math.round((takenCount / windowDoses.length) * 100);

  return {
    adherencePercentage,
    totalScheduled: windowDoses.length,
    takenCount,
    missedCount,
    snoozedCount,
  };
}

/**
 * Calculate condition improvement status deterministically
 * based on severity score trajectory and missed dose count.
 */
export function determineImprovementStatus(
  checkins: CheckinRecord[],
  recentMissedDoses: number = 0
): {
  status: HealthStatus;
  severityDelta: number;
  averageSeverity: number;
  summary: string;
} {
  if (!checkins || checkins.length === 0) {
    return {
      status: 'Stable',
      severityDelta: 0,
      averageSeverity: 0,
      summary: 'No check-in data recorded yet. Maintaining standard routine.',
    };
  }

  // Sort checkins ascending by date
  const sorted = [...checkins].sort(
    (a, b) => new Date(a.checkin_date).getTime() - new Date(b.checkin_date).getTime()
  );

  const totalSev = sorted.reduce((sum, c) => sum + c.severity_score, 0);
  const averageSeverity = Math.round((totalSev / sorted.length) * 10) / 10;

  if (sorted.length === 1) {
    const single = sorted[0].severity_score;
    const status: HealthStatus = single > 7 || recentMissedDoses >= 3 ? 'Needs Attention' : 'Stable';
    return {
      status,
      severityDelta: 0,
      averageSeverity,
      summary: `Baseline recorded at severity ${single}/10. ${
        recentMissedDoses >= 3 ? 'High missed doses detected.' : 'Monitoring trajectory.'
      }`,
    };
  }

  const firstScore = sorted[0].severity_score;
  const lastScore = sorted[sorted.length - 1].severity_score;
  // Severity delta: negative means severity dropped (symptoms improved)
  const severityDelta = lastScore - firstScore;

  let status: HealthStatus = 'Stable';
  let summary = '';

  if (recentMissedDoses >= 3 || lastScore >= 8) {
    status = 'Needs Attention';
    summary = `Alert: Current symptom severity is elevated (${lastScore}/10) with ${recentMissedDoses} missed doses.`;
  } else if (severityDelta <= -2) {
    status = 'Improving';
    summary = `Positive trend: Symptom severity dropped from ${firstScore}/10 to ${lastScore}/10 over ${sorted.length} recorded checkpoints.`;
  } else if (severityDelta >= 2) {
    status = 'Needs Attention';
    summary = `Warning: Symptom severity increased from ${firstScore}/10 to ${lastScore}/10. Review recommended.`;
  } else {
    status = 'Stable';
    summary = `Symptoms are stable (fluctuating around ${averageSeverity}/10) with good medication adherence.`;
  }

  return {
    status,
    severityDelta,
    averageSeverity,
    summary,
  };
}
