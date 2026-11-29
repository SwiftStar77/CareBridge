import { describe, it, expect } from 'vitest';
import { PatientInputSchema, formatEmergencyContact } from './patient';

const VALID_PATIENT_BASE = {
  full_name: 'Margaret Hughes',
  age: 68,
  blood_group: 'O+',
  timezone: 'Asia/Kolkata',
  emergency_contact_name: 'Robert Hughes',
  emergency_contact_phone: '+1 555-019-2831',
  conditions: ['Type 2 Diabetes', 'Hypertension'],
  breakfast_time: '08:30',
  lunch_time: '13:30',
  dinner_time: '20:30',
  bedtime_time: '22:30',
};

describe('PatientInputSchema (Strict Required vs Optional Fields)', () => {
  it('accepts a valid patient when all required fields are present and optional fields are omitted', () => {
    const result = PatientInputSchema.safeParse(VALID_PATIENT_BASE);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.allergies).toEqual([]);
      expect(result.data.pillbox_device_id).toBeUndefined();
    }
  });

  it('rejects missing required demographic fields (full_name, age, blood_group, emergency contact)', () => {
    const missingAge = PatientInputSchema.safeParse({ ...VALID_PATIENT_BASE, age: undefined });
    const missingBlood = PatientInputSchema.safeParse({ ...VALID_PATIENT_BASE, blood_group: '' });
    const missingEmergencyName = PatientInputSchema.safeParse({
      ...VALID_PATIENT_BASE,
      emergency_contact_name: '',
    });
    const missingEmergencyPhone = PatientInputSchema.safeParse({
      ...VALID_PATIENT_BASE,
      emergency_contact_phone: '',
    });

    expect(missingAge.success).toBe(false);
    expect(missingBlood.success).toBe(false);
    expect(missingEmergencyName.success).toBe(false);
    expect(missingEmergencyPhone.success).toBe(false);
  });

  it('requires at least one chronic condition', () => {
    const emptyConditions = PatientInputSchema.safeParse({
      ...VALID_PATIENT_BASE,
      conditions: [],
    });
    expect(emptyConditions.success).toBe(false);
  });

  it('rejects missing or invalid routine anchor times', () => {
    const badBreakfast = PatientInputSchema.safeParse({
      ...VALID_PATIENT_BASE,
      breakfast_time: '8:30',
    });
    const missingBedtime = PatientInputSchema.safeParse({
      ...VALID_PATIENT_BASE,
      bedtime_time: '',
    });
    expect(badBreakfast.success).toBe(false);
    expect(missingBedtime.success).toBe(false);
  });

  it('rejects invalid patient timezone identifiers', () => {
    const result = PatientInputSchema.safeParse({ ...VALID_PATIENT_BASE, timezone: 'Not/A_Timezone' });
    expect(result.success).toBe(false);
  });

  it('rejects age outside valid range', () => {
    const r1 = PatientInputSchema.safeParse({ ...VALID_PATIENT_BASE, age: -1 });
    const r2 = PatientInputSchema.safeParse({ ...VALID_PATIENT_BASE, age: 131 });
    expect(r1.success).toBe(false);
    expect(r2.success).toBe(false);
  });
});

describe('formatEmergencyContact', () => {
  it('returns formatted "Name (Phone)" when both provided', () => {
    expect(
      formatEmergencyContact({ emergency_contact_name: 'Ravi', emergency_contact_phone: '9876543210' })
    ).toBe('Ravi (9876543210)');
  });

  it('returns name only when phone is absent', () => {
    expect(
      formatEmergencyContact({ emergency_contact_name: 'Priya', emergency_contact_phone: null })
    ).toBe('Priya');
  });

  it('returns phone only when name is absent', () => {
    expect(
      formatEmergencyContact({ emergency_contact_name: null, emergency_contact_phone: '9876543210' })
    ).toBe('9876543210');
  });

  it('falls back to legacy emergency_contact string', () => {
    expect(
      formatEmergencyContact({
        emergency_contact: 'Legacy Contact 9999',
        emergency_contact_name: null,
        emergency_contact_phone: null,
      })
    ).toBe('Legacy Contact 9999');
  });

  it('returns default emptyLabel when all fields are empty', () => {
    expect(formatEmergencyContact({})).toBe('None listed');
    expect(formatEmergencyContact(null)).toBe('None listed');
    expect(formatEmergencyContact(undefined)).toBe('None listed');
  });
});
