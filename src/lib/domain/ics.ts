/**
 * RFC-5545 calendar export for patient-local recurring medication reminders.
 * Events use TZID wall-clock values so daily reminders remain at the intended
 * local time when daylight-saving offsets change.
 */
import { getDateStrInTimeZone, getZonedDateParts } from './timezone';

export interface CalendarEventMedication {
  id: string;
  drug_name: string;
  dosage: string | null;
  scheduled_times: string[];
  meal_timing: string;
  patient_name: string;
  is_sos?: boolean;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function offsetAt(date: Date, timeZone: string): number {
  const p = getZonedDateParts(date, timeZone);
  const represented = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((represented - date.getTime()) / 60000);
}

function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}${String(absolute % 60).padStart(2, '0')}`;
}

function formatTransitionStamp(instant: Date, offsetFrom: number): string {
  // DTSTART is expressed in the wall time immediately before the offset change.
  const localBeforeTransition = new Date(instant.getTime() + offsetFrom * 60000);
  return `${localBeforeTransition.getUTCFullYear()}${String(localBeforeTransition.getUTCMonth() + 1).padStart(2, '0')}${String(localBeforeTransition.getUTCDate()).padStart(2, '0')}T${String(localBeforeTransition.getUTCHours()).padStart(2, '0')}${String(localBeforeTransition.getUTCMinutes()).padStart(2, '0')}${String(localBeforeTransition.getUTCSeconds()).padStart(2, '0')}`;
}

/**
 * RFC-5545 requires VTIMEZONE definitions for referenced TZIDs. Explicitly
 * emit transitions for a 20-year horizon instead of assuming a fixed offset.
 */
function buildVTimezone(timeZone: string, fromYear: number): string[] {
  const lines = ['BEGIN:VTIMEZONE', `TZID:${timeZone}`, `X-LIC-LOCATION:${timeZone}`];
  const start = new Date(Date.UTC(fromYear, 0, 1));
  const end = new Date(Date.UTC(fromYear + 20, 0, 1));
  let previous = offsetAt(start, timeZone);
  const previousNameAtStart = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).format(start).split(' ').pop() || timeZone;
  let lastTransition = false;

  // Daily sampling detects offset changes; binary search locates each transition to a minute.
  for (let cursor = new Date(start.getTime() + 86400000); cursor < end; cursor = new Date(cursor.getTime() + 86400000)) {
    const current = offsetAt(cursor, timeZone);
    if (current === previous) continue;

    let low = cursor.getTime() - 86400000;
    let high = cursor.getTime();
    while (high - low > 60000) {
      const mid = Math.floor((low + high) / 120000) * 60000;
      if (offsetAt(new Date(mid), timeZone) === previous) low = mid;
      else high = mid;
    }

    const transition = new Date(high);
    const nextName = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).format(new Date(high + 60000)).split(' ').pop() || timeZone;
    const daylight = current > previous;
    lines.push(
      `BEGIN:${daylight ? 'DAYLIGHT' : 'STANDARD'}`,
      `DTSTART:${formatTransitionStamp(transition, previous)}`,
      `TZOFFSETFROM:${formatOffset(previous)}`,
      `TZOFFSETTO:${formatOffset(current)}`,
      `TZNAME:${nextName}`,
      `END:${daylight ? 'DAYLIGHT' : 'STANDARD'}`
    );
    previous = current;
    lastTransition = true;
  }

  if (!lastTransition) {
    lines.push(
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      `TZOFFSETFROM:${formatOffset(previous)}`,
      `TZOFFSETTO:${formatOffset(previous)}`,
      `TZNAME:${previousNameAtStart}`,
      'END:STANDARD'
    );
  }
  lines.push('END:VTIMEZONE');
  return lines;
}

export function generateIcsCalendar(
  medications: CalendarEventMedication[],
  calendarName: string = 'CareBridge Medication Schedule',
  timeZone: string = 'UTC'
): string {
  // Throw for invalid IANA zone values instead of silently exporting a wrong schedule.
  getZonedDateParts(new Date(), timeZone);
  const now = new Date();
  const nowStr = formatUtcDate(now);
  const today = getDateStrInTimeZone(now, timeZone).replace(/-/g, '');
  const year = Number(today.slice(0, 4));
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CareBridge//CareBridge Medication Manager//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    `X-WR-TIMEZONE:${timeZone}`,
    ...buildVTimezone(timeZone, year),
  ];

  for (const med of medications) {
    if (med.is_sos || !med.scheduled_times || med.scheduled_times.length === 0) continue;
    med.scheduled_times.forEach((timeStr, index) => {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(timeStr)) return;
      const dtStart = `${today}T${timeStr.replace(':', '')}00`;
      const uid = `carebridge-med-${med.id}-${index}-${timeStr.replace(':', '')}@carebridge.app`;
      const summary = `Dose: ${med.drug_name} (${med.dosage || 'Prescribed dose'})`;
      const description = `Medication reminder for ${med.patient_name}: Take ${med.drug_name} ${med.dosage || ''} (${med.meal_timing.replace(/_/g, ' ')}). Managed via CareBridge.`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${nowStr}`,
        `DTSTART;TZID=${timeZone}:${dtStart}`,
        'DURATION:PT15M',
        'RRULE:FREQ=DAILY',
        `SUMMARY:${escapeText(summary)}`,
        `DESCRIPTION:${escapeText(description)}`,
        'STATUS:CONFIRMED',
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(`Reminder: ${summary}`)}`,
        'END:VALARM',
        'END:VEVENT'
      );
    });
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
