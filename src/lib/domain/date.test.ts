import { describe, it, expect } from 'vitest';
import { formatDateDDMMYYYY } from './date';

describe('formatDateDDMMYYYY', () => {
  it('formats YYYY-MM-DD strings strictly as DD/MM/YYYY', () => {
    expect(formatDateDDMMYYYY('2026-11-28')).toBe('28/11/2026');
    expect(formatDateDDMMYYYY('2026-01-05')).toBe('05/01/2026');
  });

  it('formats ISO timestamp strings strictly as DD/MM/YYYY', () => {
    expect(formatDateDDMMYYYY('2026-03-09T14:30:00.000Z')).toBe('09/03/2026');
  });

  it('formats Date instances with zero-padded day and month', () => {
    const d = new Date(2026, 2, 7); // March 7, 2026
    expect(formatDateDDMMYYYY(d)).toBe('07/03/2026');
  });

  it('returns empty string for null or undefined', () => {
    expect(formatDateDDMMYYYY(null)).toBe('');
    expect(formatDateDDMMYYYY(undefined)).toBe('');
  });
});
