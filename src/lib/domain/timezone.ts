/**
 * Patient-local calendar helpers.
 *
 * Medication clock times are wall-clock values in the patient's IANA timezone.
 * Convert them to instants only at persistence boundaries; never interpret them
 * in the caregiver's browser timezone.
 */
const formatterCache = new Map<string, Intl.DateTimeFormat>();

const formatterCache = new Map<string, Intl.DateTimeFormat>();

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const parts = getPartsFormatter(timeZone).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

export function getDateStrInTimeZone(date: Date, timeZone: string): string {
  const p = getZonedDateParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function getTimeStrInTimeZone(date: Date, timeZone: string): string {
  const p = getZonedDateParts(date, timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Convert a patient-local YYYY-MM-DD + HH:MM wall time into a UTC ISO instant.
 * Iterative offset resolution also accounts for DST changes in the selected zone.
 */
export function zonedDateTimeToIso(dateStr: string, timeStr: string, timeZone: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = targetAsUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const p = getZonedDateParts(new Date(guess), timeZone);
    const representedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const next = targetAsUtc - (representedAsUtc - guess);
    if (next === guess) break;
    guess = next;
  }

  return new Date(guess).toISOString();
}

/** Return the UTC instant corresponding to midnight in the patient's timezone. */
export function getZonedDayStartIso(dateStr: string, timeZone: string): string {
  return zonedDateTimeToIso(dateStr, '00:00', timeZone);
}

/** Add calendar days without involving the runtime's local timezone. */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
