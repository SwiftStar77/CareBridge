import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  adjustTime,
  calculateScheduledTimes,
  DEFAULT_ANCHORS,
  RoutineAnchors,
} from './schedule';
import { formatAmPm } from './time';
import { getMealLabel } from './meal-label';
import { startRecurringChime, stopRecurringChime } from '../audio/chime';

describe('Domain: Routine Anchor Schedule Calculations', () => {
  it('adjustTime correctly offsets hours and minutes', () => {
    expect(adjustTime('08:30', 30)).toBe('09:00');
    expect(adjustTime('08:30', -30)).toBe('08:00');
    expect(adjustTime('23:45', 30)).toBe('00:15');
    expect(adjustTime('00:15', -30)).toBe('23:45');
  });

  const customAnchors: RoutineAnchors = {
    breakfast_time: '08:00',
    lunch_time: '13:00',
    dinner_time: '20:00',
    bedtime_time: '22:00',
  };

  it('calculates once_daily after_meal schedule (+30 min breakfast)', () => {
    const times = calculateScheduledTimes('once_daily', 'after_meal', customAnchors);
    expect(times).toEqual(['08:30']);
  });

  it('calculates twice_daily before_meal schedule (-30 min breakfast & dinner)', () => {
    const times = calculateScheduledTimes('twice_daily', 'before_meal', customAnchors);
    expect(times).toEqual(['07:30', '19:30']);
  });

  it('calculates thrice_daily after_meal schedule', () => {
    const times = calculateScheduledTimes('thrice_daily', 'after_meal', customAnchors);
    expect(times).toEqual(['08:30', '13:30', '20:30']);
  });

  it('calculates bedtime meal timing to bedtime anchor', () => {
    const times = calculateScheduledTimes('once_daily', 'bedtime', customAnchors);
    expect(times).toEqual(['22:00']);
  });

  it('strictly excludes as_needed_sos from recurring clock alarms', () => {
    const times = calculateScheduledTimes('as_needed_sos', 'anytime', customAnchors);
    expect(times).toEqual([]);
  });

  it('supports custom frequency times', () => {
    const times = calculateScheduledTimes('custom', 'anytime', customAnchors, ['10:00', '16:00']);
    expect(times).toEqual(['10:00', '16:00']);
  });
});

describe('Domain: 12-Hour AM/PM Time Formatting', () => {
  it('formats 24-hour times to 12-hour AM/PM', () => {
    expect(formatAmPm('08:30')).toBe('08:30 AM');
    expect(formatAmPm('13:30')).toBe('01:30 PM');
    expect(formatAmPm('00:00')).toBe('12:00 AM');
    expect(formatAmPm('12:00')).toBe('12:00 PM');
    expect(formatAmPm('22:30')).toBe('10:30 PM');
  });
});

describe('Domain: Specific Meal Labels', () => {
  it('maps meal timing + frequency + slot index to specific meal names', () => {
    expect(getMealLabel('before_meal', 'once_daily', 0)).toBe('Before Breakfast');
    expect(getMealLabel('after_meal', 'twice_daily', 0)).toBe('After Breakfast');
    expect(getMealLabel('after_meal', 'twice_daily', 1)).toBe('After Dinner');
    expect(getMealLabel('with_meal', 'thrice_daily', 1)).toBe('With Lunch');
    expect(getMealLabel('after_meal', 'four_times_daily', 3)).toBe('At Bedtime');
    expect(getMealLabel('bedtime', 'once_daily', 0)).toBe('At Bedtime');
    expect(getMealLabel('anytime', 'once_daily', 0)).toBe('Anytime');
  });
});

describe('Audio: Recurring Chime Lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    stopRecurringChime();
    vi.useRealTimers();
  });

  it('starts and cleanly stops recurring chime interval', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    startRecurringChime(10000);
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 10000);

    stopRecurringChime();
    expect(clearIntervalSpy).toHaveBeenCalled();
  });
});
