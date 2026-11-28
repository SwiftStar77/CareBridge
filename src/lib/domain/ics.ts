/**
 * Domain Logic: RFC-5545 .ics Calendar Generation
 * Produces valid iCalendar data for recurring medication alarms.
 */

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

/**
 * Generate a standard RFC-5545 .ics calendar string with recurring dose reminders
 */
export function generateIcsCalendar(
  medications: CalendarEventMedication[],
  calendarName: string = 'CareBridge Medication Schedule'
): string {
  const nowStr = formatUtcDate(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CareBridge//CareBridge Medication Manager//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calendarName}`,
    'X-WR-TIMEZONE:UTC',
  ];

  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');

  for (const med of medications) {
    // Skip SOS as-needed meds from recurring alarms
    if (med.is_sos || !med.scheduled_times || med.scheduled_times.length === 0) {
      continue;
    }

    med.scheduled_times.forEach((timeStr, index) => {
      const [h, m] = timeStr.split(':');
      if (!h || !m) return;

      const dtStart = `${year}${month}${day}T${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
      const endM = (parseInt(m, 10) + 15) % 60;
      const endH = endM < 15 ? (parseInt(h, 10) + 1) % 24 : parseInt(h, 10);
      const dtEnd = `${year}${month}${day}T${String(endH).padStart(2, '0')}${String(endM).padStart(2, '0')}00`;

      const uid = `carebridge-med-${med.id}-${index}-${timeStr.replace(':', '')}@carebridge.app`;
      const summary = `Dose: ${med.drug_name} (${med.dosage || 'Prescribed dose'})`;
      const description = `Medication reminder for ${med.patient_name}: Take ${med.drug_name} ${med.dosage || ''} (${med.meal_timing.replace('_', ' ')}). Managed via CareBridge.`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${nowStr}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        'RRULE:FREQ=DAILY',
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        'STATUS:CONFIRMED',
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:Reminder: ${summary}`,
        'END:VALARM',
        'END:VEVENT'
      );
    });
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
