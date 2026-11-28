import { describe, it, expect } from 'vitest';
import { normalizeExtractedMedicines, MealTimingEnum } from './schema';

describe('Gemini Schema Normalization & Clinical Safety Gates', () => {
  it('preserves VERIFIED status when confidence is high and dosage is present', () => {
    const raw = {
      medicines: [
        {
          drug_name: 'Amoxicillin',
          dosage: '500mg',
          frequency_type: 'thrice_daily',
          meal_timing: 'after_meal',
          duration_days: 7,
          is_sos: false,
          strip_match_status: 'MATCHED',
          verification_status: 'VERIFIED',
          confidence_score: 0.95,
        },
      ],
      voice_transcript: 'Take with food for seven days.',
      clinical_notes: 'Finish full course.',
      interaction_warnings: [],
    };

    const normalized = normalizeExtractedMedicines(raw);
    expect(normalized.medicines[0].verification_status).toBe('VERIFIED');
    expect(normalized.medicines[0].drug_name).toBe('Amoxicillin');
  });

  it('forces NEEDS_REVIEW when confidence_score < 0.85', () => {
    const raw = {
      medicines: [
        {
          drug_name: 'Atorvastatin',
          dosage: '20mg',
          frequency_type: 'once_daily',
          meal_timing: 'bedtime',
          strip_match_status: 'MATCHED',
          verification_status: 'VERIFIED',
          confidence_score: 0.72, // low confidence
        },
      ],
    };

    const normalized = normalizeExtractedMedicines(raw);
    expect(normalized.medicines[0].verification_status).toBe('NEEDS_REVIEW');
    expect(normalized.medicines[0].verification_reason).toContain('Low AI extraction confidence');
  });

  it('forces NEEDS_REVIEW on strip MISMATCH', () => {
    const raw = {
      medicines: [
        {
          drug_name: 'Metformin',
          dosage: '500mg',
          frequency_type: 'twice_daily',
          meal_timing: 'after_meal',
          strip_match_status: 'MISMATCH', // mismatch between prescription & strip
          verification_status: 'VERIFIED',
          confidence_score: 0.92,
        },
      ],
    };

    const normalized = normalizeExtractedMedicines(raw);
    expect(normalized.medicines[0].verification_status).toBe('NEEDS_REVIEW');
    expect(normalized.medicines[0].verification_reason).toContain('Discrepancy detected');
  });

  it('forces NEEDS_REVIEW when dosage is missing', () => {
    const raw = {
      medicines: [
        {
          drug_name: 'Ibuprofen',
          dosage: '', // missing
          frequency_type: 'as_needed_sos',
          meal_timing: 'after_meal',
          strip_match_status: 'NOT_PROVIDED',
          verification_status: 'VERIFIED',
          confidence_score: 0.90,
        },
      ],
    };

    const normalized = normalizeExtractedMedicines(raw);
    expect(normalized.medicines[0].verification_status).toBe('NEEDS_REVIEW');
    expect(normalized.medicines[0].verification_reason).toContain('Missing dosage');
  });
});

describe('MealTimingEnum — specific anchor values', () => {
  const specificAnchors = [
    'before_breakfast',
    'after_breakfast',
    'before_lunch',
    'after_lunch',
    'before_dinner',
    'after_dinner',
  ] as const;

  for (const anchor of specificAnchors) {
    it(`accepts "${anchor}" as a valid MealTiming`, () => {
      const result = MealTimingEnum.safeParse(anchor);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(anchor);
      }
    });
  }

  it('rejects an invalid meal_timing value', () => {
    const result = MealTimingEnum.safeParse('every_hour');
    expect(result.success).toBe(false);
  });
});
