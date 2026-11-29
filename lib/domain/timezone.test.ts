import { describe, expect, it } from 'vitest';
import {
  getDateStrInTimeZone,
  getZonedDayStartIso,
  isValidTimeZone,
  zonedDateTimeToIso,
} from './timezone';

describe('patient timezone helpers', () => {
  it('validates IANA timezone identifiers', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Not/A_Timezone')).toBe(false);
  });

  it('derives the patient-local date instead of the browser-local date', () => {
    expect(getDateStrInTimeZone(new Date('2026-11-28T20:00:00.000Z'), 'Asia/Kolkata')).toBe('2026-11-29');
  });

  it('converts patient wall-clock times to UTC instants', () => {
    expect(zonedDateTimeToIso('2026-11-29', '08:30', 'Asia/Kolkata')).toBe('2026-11-29T03:00:00.000Z');
    expect(getZonedDayStartIso('2026-11-29', 'Asia/Kolkata')).toBe('2026-11-28T18:30:00.000Z');
  });

  it('uses the correct seasonal offset for DST-observing zones', () => {
    expect(zonedDateTimeToIso('2026-01-15', '08:00', 'America/New_York')).toBe('2026-01-15T13:00:00.000Z');
    expect(zonedDateTimeToIso('2026-07-15', '08:00', 'America/New_York')).toBe('2026-07-15T12:00:00.000Z');
  });
});
