import { z } from 'zod';
import { isValidTimeZone } from '@/lib/domain/timezone';

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const BLOOD_GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

export const PatientInputSchema = z.object({
  // Patient Demographics — ALL required
  timezone: z.string().trim().min(1, 'Patient timezone is required').refine(isValidTimeZone, 'Enter a valid IANA timezone (e.g. Asia/Kolkata)'),
  full_name: z.string().trim().min(1, 'Patient full name is required').max(120),
  age: z
    .number({
      required_error: 'Age is required',
      invalid_type_error: 'Age must be a valid whole number',
    })
    .int('Age must be a whole number')
    .min(0, 'Age must be at least 0')
    .max(130, 'Age must be 130 or less'),
  blood_group: z
    .string({ required_error: 'Blood group is required' })
    .trim()
    .min(1, 'Blood group is required')
    .max(10),
  emergency_contact_name: z
    .string({ required_error: 'Emergency contact name is required' })
    .trim()
    .min(1, 'Emergency contact name is required')
    .max(120),
  emergency_contact_phone: z
    .string({ required_error: 'Emergency contact phone is required' })
    .trim()
    .min(5, 'Emergency contact phone must be at least 5 characters')
    .max(40),

  // Chronic Conditions — REQUIRED (at least 1 condition)
  conditions: z
    .array(z.string().trim().min(1, 'Condition cannot be empty'))
    .min(1, 'At least one chronic condition is required'),

  // Optional fields
  allergies: z.array(z.string().trim().min(1)).default([]),
  pillbox_device_id: z.string().trim().max(80).nullable().optional(),

  // Daily Routine Anchors — ALL required
  breakfast_time: z
    .string({ required_error: 'Breakfast time is required' })
    .regex(timeRegex, 'Invalid breakfast time format (HH:MM)'),
  lunch_time: z
    .string({ required_error: 'Lunch time is required' })
    .regex(timeRegex, 'Invalid lunch time format (HH:MM)'),
  dinner_time: z
    .string({ required_error: 'Dinner time is required' })
    .regex(timeRegex, 'Invalid dinner time format (HH:MM)'),
  bedtime_time: z
    .string({ required_error: 'Bedtime is required' })
    .regex(timeRegex, 'Invalid bedtime format (HH:MM)'),
});

export type PatientInput = z.infer<typeof PatientInputSchema>;

export interface EmergencyContactFields {
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  emergency_contact?: string | null;
}

/**
 * Formats separated emergency contact name & phone cleanly,
 * with fallback to legacy combined emergency_contact.
 */
export function formatEmergencyContact(
  patient: EmergencyContactFields | null | undefined,
  emptyLabel: string = 'None listed'
): string {
  if (!patient) return emptyLabel;

  const name = patient.emergency_contact_name?.trim();
  const phone = patient.emergency_contact_phone?.trim();

  if (name && phone) {
    return `${name} (${phone})`;
  }
  if (name) {
    return name;
  }
  if (phone) {
    return phone;
  }
  if (patient.emergency_contact?.trim()) {
    return patient.emergency_contact.trim();
  }
  return emptyLabel;
}
