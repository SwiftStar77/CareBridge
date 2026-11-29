import { getDateStrInTimeZone, zonedDateTimeToIso } from '@/lib/domain/timezone';

/**
 * Domain Helper: Deterministic Dose-Log-to-Slot Matching
 * Matches today's dose_logs to medication scheduled_times slots by slot_index
 * (with chronological fallback for legacy rows without slot_index),
 * preserving TAKEN / SNOOZED / MISSED status even when scheduled times change.
 */

export interface MedicationSlotInput {
  id: string;
  patient_id?: string;
  patient_name?: string;
  drug_name: string;
  dosage: string | null;
  meal_timing: string;
  frequency_type: string;
  scheduled_times: string[] | null;
  is_sos?: boolean;
}

export interface DoseLogInput {
  id?: string;
  medication_id: string;
  scheduled_for: string;
  actioned_at?: string;
  status: 'PENDING' | 'TAKEN' | 'SNOOZED' | 'MISSED';
  slot_index?: number | null;
}

export interface CompiledDoseSlot {
  id: string; // unique key: med_id + slot_index
  medication_id: string;
  patient_id?: string;
  patient_name?: string;
  drug_name: string;
  dosage: string | null;
  meal_timing: string;
  frequency_type: string;
  scheduled_time: string;
  scheduled_datetime: string;
  slot_index: number;
  status: 'PENDING' | 'TAKEN' | 'SNOOZED' | 'MISSED';
  log_id?: string;
  actioned_at?: string;
}

export function getLocalDateStr(date = new Date(), timeZone?: string): string {
  if (timeZone) return getDateStrInTimeZone(date, timeZone);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function matchDoseLogsToSlots(
  medications: MedicationSlotInput[],
  doseLogs: DoseLogInput[],
  todayStr: string = getLocalDateStr(),
  timeZone?: string
): CompiledDoseSlot[] {
  const items: CompiledDoseSlot[] = [];
  const scheduledMeds = medications.filter((m) => !m.is_sos && m.frequency_type !== 'as_needed_sos');

  for (const med of scheduledMeds) {
    const times = [...(med.scheduled_times || [])].sort();

    // Filter logs for this medication
    const medLogs = doseLogs
      .filter((l) => l.medication_id === med.id)
      .sort((a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime());

    const usedLogIds = new Set<string>();

    times.forEach((time, slotIndex) => {
      // Persist the patient's wall-clock slot as a real UTC instant.
      const scheduledIso = timeZone
        ? zonedDateTimeToIso(todayStr, time, timeZone)
        : `${todayStr}T${time}:00.000Z`;

      // 1. Prefer explicit slot_index match
      let matchingLog = medLogs.find(
        (l) => typeof l.slot_index === 'number' && l.slot_index === slotIndex
      );

      // 2. Fallback: exact time string match if not already used
      if (!matchingLog) {
        matchingLog = medLogs.find((l) => {
          const key = l.id || l.scheduled_for;
          if (usedLogIds.has(key)) return false;
          return typeof l.scheduled_for === 'string' && l.scheduled_for.includes(time);
        });
      }

      // 3. Fallback: positional order match for legacy logs without slot_index
      if (!matchingLog) {
        const legacyUnmatched = medLogs.filter(
          (l) => (l.slot_index === null || l.slot_index === undefined) && !usedLogIds.has(l.id || l.scheduled_for)
        );
        if (legacyUnmatched.length > 0 && slotIndex < medLogs.length) {
          matchingLog = legacyUnmatched[0];
        }
      }

      if (matchingLog) {
        usedLogIds.add(matchingLog.id || matchingLog.scheduled_for);
      }

      items.push({
        id: `${med.id}_slot_${slotIndex}`,
        medication_id: med.id,
        patient_id: med.patient_id,
        patient_name: med.patient_name,
        drug_name: med.drug_name,
        dosage: med.dosage,
        meal_timing: med.meal_timing,
        frequency_type: med.frequency_type,
        scheduled_time: time,
        scheduled_datetime: scheduledIso,
        slot_index: slotIndex,
        status: matchingLog ? matchingLog.status : 'PENDING',
        log_id: matchingLog?.id,
        actioned_at: matchingLog?.actioned_at,
      });
    });
  }

  return items.sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time));
}
