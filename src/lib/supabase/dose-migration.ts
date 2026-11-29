import { getLocalDateStr } from '@/lib/domain/dose-matching';
import { addDaysToDateStr, getZonedDayStartIso, zonedDateTimeToIso } from '@/lib/domain/timezone';

/**
 * Updates today's dose_logs.scheduled_for timestamps for a medication when its
 * scheduled_times change (e.g., anchor update or manual slot edit), so existing
 * TAKEN / SNOOZED / MISSED logs stay aligned with their slot and new time.
 */
export async function migrateTodayDoseLogsForMedication(
  supabase: any,
  ownerId: string,
  medicationId: string,
  newScheduledTimes: string[],
  timeZone: string = 'UTC'
): Promise<void> {
  if (!newScheduledTimes || newScheduledTimes.length === 0) return;

  // Anchor changes migrate logs according to the patient's calendar day.
  const todayStr = getLocalDateStr(new Date(), timeZone);
  const startOfDayIso = getZonedDayStartIso(todayStr, timeZone);
  const endOfDayIso = getZonedDayStartIso(addDaysToDateStr(todayStr, 1), timeZone);

  const { data: logs, error } = await supabase
    .from('dose_logs')
    .select('id, scheduled_for, slot_index')
    .eq('medication_id', medicationId)
    .eq('owner_id', ownerId)
    .gte('scheduled_for', startOfDayIso)
    .lt('scheduled_for', endOfDayIso)
    .order('scheduled_for', { ascending: true });

  if (error || !logs || logs.length === 0) return;

  const sortedTimes = [...newScheduledTimes].sort();

  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    const slotIdx =
      typeof log.slot_index === 'number' && log.slot_index >= 0 && log.slot_index < sortedTimes.length
        ? log.slot_index
        : Math.min(i, sortedTimes.length - 1);

    const newTime = sortedTimes[slotIdx];
    if (!newTime) continue;

    const newScheduledFor = zonedDateTimeToIso(todayStr, newTime, timeZone);
    await supabase
      .from('dose_logs')
      .update({
        scheduled_for: newScheduledFor,
        slot_index: slotIdx,
      })
      .eq('id', log.id)
      .eq('owner_id', ownerId);
  }
}
