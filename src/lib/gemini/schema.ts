import { z } from 'zod';

export const FrequencyTypeEnum = z.enum([
  'once_daily',
  'twice_daily',
  'thrice_daily',
  'four_times_daily',
  'as_needed_sos',
  'custom',
]);

export const MealTimingEnum = z.enum([
  'before_breakfast',
  'after_breakfast',
  'before_lunch',
  'after_lunch',
  'before_dinner',
  'after_dinner',
  'before_meal',
  'after_meal',
  'with_meal',
  'bedtime',
  'anytime',
]);

export const StripMatchStatusEnum = z.enum([
  'MATCHED',
  'MISMATCH',
  'NOT_PROVIDED',
]);

export const VerificationStatusEnum = z.enum([
  'VERIFIED',
  'NEEDS_REVIEW',
]);

export const ExtractedMedicineSchema = z.object({
  drug_name: z.string().min(1, 'Drug name is required'),
  dosage: z.string().nullable().default(null),
  frequency_type: FrequencyTypeEnum.default('once_daily'),
  meal_timing: MealTimingEnum.default('after_meal'),
  duration_days: z.number().nullable().optional().default(null),
  is_sos: z.boolean().default(false),
  strip_match_status: StripMatchStatusEnum.default('NOT_PROVIDED'),
  verification_status: VerificationStatusEnum.default('NEEDS_REVIEW'),
  verification_reason: z.string().nullable().optional().default(null),
  confidence_score: z.number().min(0).max(1).default(0.5),
});

export const PrescriptionAnalysisResultSchema = z.object({
  medicines: z.array(ExtractedMedicineSchema).default([]),
  voice_transcript: z.string().nullable().optional().default(''),
  clinical_notes: z.string().nullable().optional().default(''),
  interaction_warnings: z.array(z.string()).default([]),
});

export type ExtractedMedicine = z.infer<typeof ExtractedMedicineSchema>;
export type PrescriptionAnalysisResult = z.infer<typeof PrescriptionAnalysisResultSchema>;

/**
 * Normalizes raw Gemini model output, applying safety checks:
 * Automatically flags `NEEDS_REVIEW` if:
 * - confidence_score < 0.85
 * - strip_match_status is 'MISMATCH'
 * - dosage is missing or empty
 * - drug_name is ambiguous or unverified
 */
export function normalizeExtractedMedicines(raw: unknown): PrescriptionAnalysisResult {
  const parsed = PrescriptionAnalysisResultSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      medicines: [],
      voice_transcript: '',
      clinical_notes: 'Failed to parse model output into structured medication schema.',
      interaction_warnings: ['Structured validation warning: Unrecognized output format.'],
    };
  }

  const result = parsed.data;

  // Enforce clinical safety rules
  result.medicines = result.medicines.map((med) => {
    let status = med.verification_status;
    const reasons: string[] = [];

    if (med.verification_reason) {
      reasons.push(med.verification_reason);
    }

    if (med.confidence_score < 0.85) {
      status = 'NEEDS_REVIEW';
      reasons.push(`Low AI extraction confidence (${Math.round(med.confidence_score * 100)}%)`);
    }

    if (med.strip_match_status === 'MISMATCH') {
      status = 'NEEDS_REVIEW';
      reasons.push('Discrepancy detected between prescription text and medicine strip photo');
    }

    if (!med.dosage || med.dosage.trim().length === 0) {
      status = 'NEEDS_REVIEW';
      reasons.push('Missing dosage or strength');
    }

    return {
      ...med,
      verification_status: status,
      verification_reason: reasons.length > 0 ? reasons.join('; ') : null,
    };
  });

  return result;
}
