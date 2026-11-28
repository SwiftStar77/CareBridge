/**
 * Domain Helper: Specific Meal Label Generator
 * Converts meal_timing + frequency + slot index into human-readable labels.
 * Supports both specific meal anchors (Before Breakfast, After Lunch, etc.)
 * and legacy generic meal_timing values (before_meal, after_meal, etc.).
 */

import type { FrequencyType, MealTiming } from './schedule';

const SPECIFIC_MEAL_LABELS: Record<string, string> = {
  before_breakfast: 'Before Breakfast',
  after_breakfast: 'After Breakfast',
  before_lunch: 'Before Lunch',
  after_lunch: 'After Lunch',
  before_dinner: 'Before Dinner',
  after_dinner: 'After Dinner',
  bedtime: 'At Bedtime',
  anytime: 'Anytime',
  as_needed_sos: 'As Needed',
};

// Meal anchor names by frequency slot index
const SLOT_MEAL_NAMES: Record<string, string[]> = {
  once_daily: ['Breakfast'],
  twice_daily: ['Breakfast', 'Dinner'],
  thrice_daily: ['Breakfast', 'Lunch', 'Dinner'],
  four_times_daily: ['Breakfast', 'Lunch', 'Dinner', 'Bedtime'],
  as_needed_sos: [],
  custom: [],
};

/**
 * Returns a specific meal label for a dose slot.
 */
export function getMealLabel(
  mealTiming: MealTiming | string,
  frequency: FrequencyType | string,
  slotIndex = 0
): string {
  if (mealTiming === 'bedtime') return 'At Bedtime';
  if (mealTiming === 'anytime') return 'Anytime';
  if (mealTiming === 'as_needed_sos') return 'As Needed';

  if (frequency === 'once_daily' && SPECIFIC_MEAL_LABELS[mealTiming]) {
    return SPECIFIC_MEAL_LABELS[mealTiming];
  }

  // For four_times_daily the last slot is bedtime regardless of meal_timing
  if (frequency === 'four_times_daily' && slotIndex === 3) return 'At Bedtime';

  const slots = SLOT_MEAL_NAMES[frequency] ?? [];
  const mealName = slots[slotIndex] ?? slots[0] ?? 'Meal';

  if (
    mealTiming === 'before_meal' ||
    mealTiming === 'before_breakfast' ||
    mealTiming === 'before_lunch' ||
    mealTiming === 'before_dinner'
  ) {
    return frequency === 'once_daily' && SPECIFIC_MEAL_LABELS[mealTiming]
      ? SPECIFIC_MEAL_LABELS[mealTiming]
      : `Before ${mealName}`;
  }

  if (
    mealTiming === 'after_meal' ||
    mealTiming === 'after_breakfast' ||
    mealTiming === 'after_lunch' ||
    mealTiming === 'after_dinner'
  ) {
    return frequency === 'once_daily' && SPECIFIC_MEAL_LABELS[mealTiming]
      ? SPECIFIC_MEAL_LABELS[mealTiming]
      : `After ${mealName}`;
  }

  if (mealTiming === 'with_meal') {
    return `With ${mealName}`;
  }

  return SPECIFIC_MEAL_LABELS[mealTiming] ?? mealTiming.replace(/_/g, ' ');
}
