import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_GEMINI_MODEL,
  getActiveGeminiModel,
  analyzePrescriptionMedia,
} from './analyzer';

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

describe('Gemini Multimodal Extraction Layer (@google/genai)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test-server-key' };
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('defaults to gemini-3.5-flash-lite when GEMINI_MODEL is unset', () => {
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
    expect(getActiveGeminiModel()).toBe('gemini-3.5-flash-lite');

    process.env.GEMINI_MODEL = '   ';
    expect(getActiveGeminiModel()).toBe('gemini-3.5-flash-lite');
  });

  it('switches to gemini-3.8-flash via GEMINI_MODEL environment variable', () => {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    expect(getActiveGeminiModel()).toBe('gemini-3.8-flash');
  });

  it('calls @google/genai with structured JSON schema, systemInstruction, and maps deterministic anchor times', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        medicines: [
          {
            drug_name: 'Metformin',
            dosage: '500 mg',
            frequency_type: 'twice_daily',
            meal_timing: 'after_meal',
            duration_days: 30,
            is_sos: false,
            strip_match_status: 'MATCHED',
            verification_status: 'VERIFIED',
            verification_reason: null,
            confidence_score: 0.96,
          },
        ],
        voice_transcript: 'Subah aur raat khane ke baad leni hai.',
        clinical_notes: 'Code-switched Hindi/English note transcribed.',
        interaction_warnings: [],
      }),
    });

    const result = await analyzePrescriptionMedia(
      [
        {
          inlineData: {
            data: Buffer.from('fake-image-bytes').toString('base64'),
            mimeType: 'image/jpeg',
          },
        },
      ],
      'Doctor note',
      {
        breakfast_time: '08:00',
        lunch_time: '13:00',
        dinner_time: '20:00',
        bedtime_time: '22:30',
      }
    );

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    const callArgs = mockGenerateContent.mock.calls[0][0];
    expect(callArgs.model).toBe('gemini-3.8-flash');
    expect(callArgs.config.responseMimeType).toBe('application/json');
    expect(callArgs.config.responseSchema).toBeDefined();
    expect(callArgs.config.systemInstruction).toContain('CareBridge AI');

    expect(result.scheduled_medicines).toHaveLength(1);
    expect(result.scheduled_medicines[0].verification_status).toBe('VERIFIED');
    expect(result.scheduled_medicines[0].scheduled_times).toEqual(['08:30', '20:30']);
    expect(result.voice_transcript).toBe('Subah aur raat khane ke baad leni hai.');
  });

  it('returns safe NEEDS_REVIEW fallback without leaking internal errors when SDK fails', async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error('Internal secret API quota trace'));

    const result = await analyzePrescriptionMedia([], 'Unclear note');
    expect(result.medicines[0].verification_status).toBe('NEEDS_REVIEW');
    expect(result.medicines[0].verification_reason).not.toContain('Internal secret API quota trace');
    expect(result.scheduled_medicines).toHaveLength(1);
    expect(result.scheduled_medicines[0].verification_status).toBe('NEEDS_REVIEW');
  });
});
