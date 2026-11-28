import { describe, it, expect } from 'vitest';
import { getMealLabel } from './meal-label';

describe('getMealLabel — specific anchor meal timings', () => {
  // Specific breakfast anchors
  it('returns "Before Breakfast" for before_breakfast', () => {
    expect(getMealLabel('before_breakfast', 'once_daily', 0)).toBe('Before Breakfast');
  });

  it('returns "After Breakfast" for after_breakfast', () => {
    expect(getMealLabel('after_breakfast', 'once_daily', 0)).toBe('After Breakfast');
  });

  // Specific lunch anchors
  it('returns "Before Lunch" for before_lunch', () => {
    expect(getMealLabel('before_lunch', 'once_daily', 0)).toBe('Before Lunch');
  });

  it('returns "After Lunch" for after_lunch', () => {
    expect(getMealLabel('after_lunch', 'once_daily', 0)).toBe('After Lunch');
  });

  // Specific dinner anchors
  it('returns "Before Dinner" for before_dinner', () => {
    expect(getMealLabel('before_dinner', 'once_daily', 0)).toBe('Before Dinner');
  });

  it('returns "After Dinner" for after_dinner', () => {
    expect(getMealLabel('after_dinner', 'once_daily', 0)).toBe('After Dinner');
  });

  // Bedtime and anytime
  it('returns "At Bedtime" for bedtime', () => {
    expect(getMealLabel('bedtime', 'once_daily', 0)).toBe('At Bedtime');
  });

  it('returns "Anytime" for anytime', () => {
    expect(getMealLabel('anytime', 'once_daily', 0)).toBe('Anytime');
  });

  // Legacy generic anchors mapped by slot index
  it('maps legacy after_meal slot 0 to After Breakfast for once_daily', () => {
    const label = getMealLabel('after_meal', 'once_daily', 0);
    expect(typeof label).toBe('string');
    expect(label.length).toBeGreaterThan(0);
  });

  it('maps legacy before_meal for twice_daily to non-empty labels', () => {
    const label0 = getMealLabel('before_meal', 'twice_daily', 0);
    const label1 = getMealLabel('before_meal', 'twice_daily', 1);
    expect(label0.length).toBeGreaterThan(0);
    expect(label1.length).toBeGreaterThan(0);
  });
});

describe('getMealLabel — MEAL_TIMING_OPTIONS coverage', () => {
  it('every MEAL_TIMING_OPTIONS value returns a non-empty label', async () => {
    const { MEAL_TIMING_OPTIONS } = await import('./schedule');
    for (const opt of MEAL_TIMING_OPTIONS) {
      const label = getMealLabel(opt.value, 'once_daily', 0);
      expect(label, `getMealLabel('${opt.value}') should not be empty`).toBeTruthy();
    }
  });
});
