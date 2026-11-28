/**
 * Domain Logic: Routine Anchor Time Mapping
 * Deterministically maps medication frequency + meal timing to concrete clock times
 * based on patient daily routine anchors.
 */

export type FrequencyType =
  | 'once_daily'
  | 'twice_daily'
  | 'thrice_daily'
  | 'four_times_daily'
  | 'as_needed_sos'
  | 'custom';

export type MealTiming =
  | 'before_breakfast'
  | 'after_breakfast'
  | 'before_lunch'
  | 'after_lunch'
  | 'before_dinner'
  | 'after_dinner'
  | 'before_meal'
  | 'after_meal'
  | 'with_meal'
  | 'bedtime'
  | 'anytime';

export const MEAL_TIMING_OPTIONS: Array<{ value: MealTiming; label: string }> = [
  { value: 'before_breakfast', label: 'Before Breakfast' },
  { value: 'after_breakfast', label: 'After Breakfast' },
  { value: 'before_lunch', label: 'Before Lunch' },
  { value: 'after_lunch', label: 'After Lunch' },
  { value: 'before_dinner', label: 'Before Dinner' },
  { value: 'after_dinner', label: 'After Dinner' },
  { value: 'bedtime', label: 'At Bedtime' },
  { value: 'anytime', label: 'Anytime' },
];

export interface RoutineAnchors {
  breakfast_time: string; // e.g. "08:30"
  lunch_time: string;     // e.g. "13:30"
  dinner_time: string;    // e.g. "20:30"
  bedtime_time: string;   // e.g. "22:30"
}

export const DEFAULT_ANCHORS: RoutineAnchors = {
  breakfast_time: '08:30',
  lunch_time: '13:30',
  dinner_time: '20:30',
  bedtime_time: '22:30',
};

/**
 * Adjust a "HH:MM" string by adding/subtracting minutes, wrapping within 24 hours.
 */
export function adjustTime(timeStr: string, deltaMinutes: number): string {
  const [hStr, mStr] = timeStr.split(':');
  let hours = parseInt(hStr, 10);
  let minutes = parseInt(mStr, 10);

  if (isNaN(hours) || isNaN(minutes)) {
    return timeStr;
  }

  let totalMinutes = hours * 60 + minutes + deltaMinutes;
  // Handle wrap-around across midnight
  totalMinutes = ((totalMinutes % 1440) + 1440) % 1440;

  const newH = Math.floor(totalMinutes / 60);
  const newM = totalMinutes % 60;

  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
}

/**
 * Deterministically calculate scheduled clock times for a medication
 */
export function calculateScheduledTimes(
  frequency: FrequencyType,
  mealTiming: MealTiming,
  anchors: RoutineAnchors = DEFAULT_ANCHORS,
  customTimes?: string[]
): string[] {
  // As-needed SOS medications have no recurring clock schedule
  if (frequency === 'as_needed_sos') {
    return [];
  }

  if (frequency === 'custom' && customTimes && customTimes.length > 0) {
    return [...customTimes].sort();
  }

  // Bedtime timing is tied to bedtime anchor
  if (mealTiming === 'bedtime') {
    return [anchors.bedtime_time];
  }

  // Meal offset: 30 mins before, 30 mins after, or at meal time
  const isBefore =
    mealTiming === 'before_meal' ||
    mealTiming === 'before_breakfast' ||
    mealTiming === 'before_lunch' ||
    mealTiming === 'before_dinner';
  const isAfter =
    mealTiming === 'after_meal' ||
    mealTiming === 'after_breakfast' ||
    mealTiming === 'after_lunch' ||
    mealTiming === 'after_dinner';
  const offset = isBefore ? -30 : isAfter ? 30 : 0;

  switch (frequency) {
    case 'once_daily': {
      if (mealTiming === 'before_lunch' || mealTiming === 'after_lunch') {
        return [adjustTime(anchors.lunch_time, offset)];
      }
      if (mealTiming === 'before_dinner' || mealTiming === 'after_dinner') {
        return [adjustTime(anchors.dinner_time, offset)];
      }
      return [adjustTime(anchors.breakfast_time, offset)];
    }

    case 'twice_daily':
      // Morning and night (breakfast and dinner)
      return [
        adjustTime(anchors.breakfast_time, offset),
        adjustTime(anchors.dinner_time, offset),
      ].sort();

    case 'thrice_daily':
      // Morning, afternoon, night (breakfast, lunch, dinner)
      return [
        adjustTime(anchors.breakfast_time, offset),
        adjustTime(anchors.lunch_time, offset),
        adjustTime(anchors.dinner_time, offset),
      ].sort();

    case 'four_times_daily':
      // Morning, afternoon, evening, bedtime
      return [
        adjustTime(anchors.breakfast_time, offset),
        adjustTime(anchors.lunch_time, offset),
        adjustTime(anchors.dinner_time, offset),
        anchors.bedtime_time,
      ].sort();

    default:
      return [adjustTime(anchors.breakfast_time, offset)];
  }
}
