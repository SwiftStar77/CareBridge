import { describe, it, expect } from 'vitest';
import { generateIcsCalendar, CalendarEventMedication } from './ics';

describe('Domain: RFC-5545 .ics Calendar Generator', () => {
  const sampleMeds: CalendarEventMedication[] = [
    {
      id: 'med-1',
      drug_name: 'Metformin',
      dosage: '500mg',
      scheduled_times: ['09:00', '21:00'],
      meal_timing: 'after_meal',
      patient_name: 'Jane Doe',
      is_sos: false,
    },
    {
      id: 'med-sos',
      drug_name: 'Paracetamol',
      dosage: '650mg',
      scheduled_times: [],
      meal_timing: 'anytime',
      patient_name: 'Jane Doe',
      is_sos: true,
    },
  ];

  it('generates valid VCALENDAR with header and daily recurring VEVENTs', () => {
    const ics = generateIcsCalendar(sampleMeds, 'CareBridge Test Calendar');

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//CareBridge//CareBridge Medication Manager//EN');
    expect(ics).toContain('X-WR-CALNAME:CareBridge Test Calendar');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('SUMMARY:Dose: Metformin (500mg)');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT5M');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('uses the selected patient timezone for recurring local-time events', () => {
    const ics = generateIcsCalendar(sampleMeds, 'Patient Calendar', 'Asia/Kolkata');
    expect(ics).toContain('X-WR-TIMEZONE:Asia/Kolkata');
    expect(ics).toContain('TZID:Asia/Kolkata');
    expect(ics).toContain('DTSTART;TZID=Asia/Kolkata:');
    expect(ics).toContain('DURATION:PT15M');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).not.toContain('X-WR-TIMEZONE:UTC');
    expect(ics).not.toContain('Paracetamol');
  });

  it('encodes daylight-saving transitions using the pre-transition local wall time', () => {
    const ics = generateIcsCalendar(sampleMeds, 'New York Calendar', 'America/New_York');
    expect(ics).toContain('BEGIN:DAYLIGHT');
    expect(ics).toContain('BEGIN:STANDARD');
    expect(ics).toContain('DTSTART:20260308T020000');
    expect(ics).toContain('DTSTART:20261101T020000');
  });

  it('strictly excludes SOS as-needed medications from recurring alarm events', () => {
    const ics = generateIcsCalendar(sampleMeds);
    expect(ics).not.toContain('Paracetamol');
  });
});
