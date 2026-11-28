import { getLocalDateStr } from '@/lib/domain/dose-matching';

/**
 * Updates today's dose_logs.scheduled_for timestamps for a medication when its
 * scheduled_times change (e.g., anchor update or manual slot edit), so existing
 * TAKEN / SNOOZED / MISSED logs stay aligned with their slot and new time.
 */
export async function migrateTodayDoseLogsForMedication(
  supabase: any,
  ownerId: string,
  medicationId: string,
  newScheduledTimes: string[]
): Promise<void> {
  if (!newScheduledTimes || newScheduledTimes.length === 0) return;

  const todayStr = getLocalDateStr();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const { data: logs, error } = await supabase
    .from('dose_logs')
    .select('id, scheduled_for, slot_index')
    .eq('medication_id', medicationId)
    .eq('owner_id', ownerId)
    .gte('scheduled_for', startOfDay.toISOString())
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

    const newScheduledFor = `${todayStr}T${newTime}:00.000Z`;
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
