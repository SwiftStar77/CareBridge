/**
 * Domain Helper: Check-In Fingerprint for Gating Gemini Insights
 * Produces a deterministic fingerprint of the patient's latest check-in state
 * so Gemini insights are generated at most once per check-in state.
 */

export interface CheckinFingerprintInput {
  id?: string;
  checkin_date: string;
  created_at?: string;
}

export function computeCheckinFingerprint(
  checkins: CheckinFingerprintInput[]
): string {
  if (!checkins || checkins.length === 0) {
    return 'no_checkins';
  }

  const sorted = [...checkins].sort((a, b) => {
    const dateCmp = (b.checkin_date || '').localeCompare(a.checkin_date || '');
    if (dateCmp !== 0) return dateCmp;
    const createdCmp = (b.created_at || '').localeCompare(a.created_at || '');
    if (createdCmp !== 0) return createdCmp;
    return (b.id || '').localeCompare(a.id || '');
  });

  const latest = sorted[0];
  return `${latest.id || latest.checkin_date}:${checkins.length}:${latest.created_at || ''}`;
}
