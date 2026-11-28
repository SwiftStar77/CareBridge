import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildBriefPrompt,
  generatePersonalizedClinicalInsights,
  PatientBriefReportInput,
} from './brief-analyzer';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: vi.fn().mockImplementation(() => ({
      models: {
        generateContent: mockGenerateContent,
      },
    })),
  };
});

const SAMPLE_BRIEF_INPUT: PatientBriefReportInput = {
  patient: {
    full_name: 'Margaret Hughes',
    age: 68,
    blood_group: 'O+',
    conditions: ['Type 2 Diabetes', 'Hypertension'],
    allergies: ['Penicillin'],
  },
  medications: [
    {
      drug_name: 'Metformin',
      dosage: '500 mg',
      frequency_type: 'twice_daily',
      meal_timing: 'after_meal',
      verification_status: 'VERIFIED',
    },
  ],
  adherenceSummary: {
    adherence7Pct: 86,
    adherence30Pct: 90,
    missedCount7: 2,
    takenCount7: 12,
    totalScheduled7: 14,
  },
  checkins: [
    {
      checkin_date: '2026-11-27',
      severity_score: 4,
      energy_score: 7,
      vitals_json: { blood_pressure: '126/80', blood_glucose: '118 mg/dL' },
      voice_transcript: 'Morning glucose steady.',
    },
  ],
};

describe('Gemini Condition-Tailored Clinical Brief Analyzer', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test-server-key' };
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('builds a prompt tailored to the patient specific conditions, allergies, meds, and check-ins', () => {
    const prompt = buildBriefPrompt(SAMPLE_BRIEF_INPUT);
    expect(prompt).toContain('Type 2 Diabetes, Hypertension');
    expect(prompt).toContain('Penicillin');
    expect(prompt).toContain('Metformin (500 mg)');
    expect(prompt).toContain('126/80');
    expect(prompt).toContain('86%');
  });

  it('generates structured condition-focused insights using GEMINI_MODEL', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        condition_recovery_summary: 'Glycemic and blood pressure readings are stabilizing.',
        adherence_impact_notes: '86% adherence supports Type 2 Diabetes control.',
        condition_focused_highlights: [
          {
            condition: 'Type 2 Diabetes',
            status_note: 'Fasting glucose 118 mg/dL is within stable tracking range.',
            relevant_symptoms: ['Mild fatigue'],
          },
        ],
        clinician_questions: ['Should Metformin evening timing stay after dinner?'],
      }),
    });

    const res = await generatePersonalizedClinicalInsights(SAMPLE_BRIEF_INPUT);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-3.8-flash');
    expect(res.condition_focused_highlights[0].condition).toBe('Type 2 Diabetes');
    expect(res.clinician_questions).toHaveLength(1);
    expect(res.clinical_disclaimer).toContain('not an autonomous diagnosis');
  });

  it('returns safe condition-aware fallback when SDK fails', async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error('INTERNAL_TIMEOUT'));
    const res = await generatePersonalizedClinicalInsights(SAMPLE_BRIEF_INPUT);
    expect(res.condition_recovery_summary).toContain('Type 2 Diabetes, Hypertension');
    expect(res.condition_focused_highlights).toHaveLength(2);
    expect(res.clinical_disclaimer).toContain('licensed clinician');
  });
});
