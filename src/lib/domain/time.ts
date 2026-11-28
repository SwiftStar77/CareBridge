/**
 * Domain Helper: 12-Hour AM/PM Time Formatter
 * Converts "HH:MM" (24-hour) strings to "hh:MM AM/PM" for display.
 */

/**
 * Format a 24-hour "HH:MM" string as 12-hour AM/PM.
 * "08:30" → "08:30 AM", "13:30" → "01:30 PM", "00:00" → "12:00 AM", "12:00" → "12:00 PM"
 */
export function formatAmPm(timeStr: string): string {
  if (!timeStr || typeof timeStr !== 'string') return timeStr;
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}
