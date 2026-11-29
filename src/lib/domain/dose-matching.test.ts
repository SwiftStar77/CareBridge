import { describe, it, expect } from 'vitest';
import { matchDoseLogsToSlots } from './dose-matching';

describe('Domain: Slot-Based Dose-Log Matching', () => {
  it('preserves TAKEN status when routine anchors or medication scheduled_times change', () => {
    const medsAfterTimeChange = [
      {
        id: 'med-1',
        drug_name: 'Metformin',
        dosage: '500mg',
        meal_timing: 'after_meal',
        frequency_type: 'twice_daily',
        scheduled_times: ['09:00', '21:00'], // shifted from 08:30, 20:30
        is_sos: false,
      },
    ];

    const existingLogs = [
      {
        id: 'log-1',
        medication_id: 'med-1',
        scheduled_for: '2026-11-28T08:30:00.000Z',
        status: 'TAKEN' as const,
        slot_index: 0,
      },
    ];

    const compiled = matchDoseLogsToSlots(medsAfterTimeChange, existingLogs, '2026-11-28');
    expect(compiled).toHaveLength(2);
    expect(compiled[0].scheduled_time).toBe('09:00');
    expect(compiled[0].status).toBe('TAKEN');
    expect(compiled[0].log_id).toBe('log-1');
    expect(compiled[1].scheduled_time).toBe('21:00');
    expect(compiled[1].status).toBe('PENDING');
  });

  it('preserves TAKEN status for legacy logs without slot_index via positional fallback', () => {
    const medsAfterTimeChange = [
      {
        id: 'med-1',
        drug_name: 'Amlodipine',
        dosage: '5mg',
        meal_timing: 'after_meal',
        frequency_type: 'once_daily',
        scheduled_times: ['09:30'], // shifted from 08:30
        is_sos: false,
      },
    ];

    const legacyLogs = [
      {
        id: 'log-legacy',
        medication_id: 'med-1',
        scheduled_for: '2026-11-28T08:30:00.000Z',
        status: 'TAKEN' as const,
        slot_index: null,
      },
    ];

    const compiled = matchDoseLogsToSlots(medsAfterTimeChange, legacyLogs, '2026-11-28');
    expect(compiled).toHaveLength(1);
    expect(compiled[0].status).toBe('TAKEN');
    expect(compiled[0].log_id).toBe('log-legacy');
  });
  it('stores scheduled instants using the selected patient timezone', () => {
    const slots = matchDoseLogsToSlots(
      [{
        id: 'med-tz',
        drug_name: 'Metformin',
        dosage: '500mg',
        meal_timing: 'after_meal',
        frequency_type: 'once_daily',
        scheduled_times: ['08:30'],
        is_sos: false,
      }],
      [],
      '2026-11-29',
      'Asia/Kolkata'
    );

    expect(slots[0].scheduled_datetime).toBe('2026-11-29T03:00:00.000Z');
  });

});
