import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { analyzeCheckinMedia } from './checkin-analyzer';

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

describe('Gemini Check-In Extraction Layer (@google/genai)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test-server-key' };
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('extracts structured severity, energy, vitals, and transcript using default model', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        severity_score: 3,
        energy_score: 8,
        blood_pressure: '122/78',
        blood_glucose: '110 mg/dL',
        heart_rate: '74 bpm',
        voice_transcript: 'Feeling much better today, mild fatigue only.',
        ai_summary: 'Patient reports low symptom severity (3/10) and good energy (8/10).',
      }),
    });

    const result = await analyzeCheckinMedia(
      [{ inlineData: { data: 'ZmFrZQ==', mimeType: 'audio/webm' } }],
      ''
    );

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
    expect(result.severity_score).toBe(3);
    expect(result.energy_score).toBe(8);
    expect(result.blood_pressure).toBe('122/78');
    expect(result.blood_glucose).toBe('110 mg/dL');
    expect(result.heart_rate).toBe('74 bpm');
    expect(result.voice_transcript).toContain('Feeling much better');
  });

  it('clamps out-of-range scores between 1 and 10 and honors GEMINI_MODEL', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        severity_score: 15,
        energy_score: -2,
        ai_summary: 'Clamped scores test.',
      }),
    });

    const result = await analyzeCheckinMedia([], 'Short note');
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-3.8-flash');
    expect(result.severity_score).toBe(10);
    expect(result.energy_score).toBe(1);
  });

  it('returns safe fallback without leaking internal errors when SDK fails', async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error('SECRET_INTERNAL_STACK'));

    const result = await analyzeCheckinMedia([], 'Headache note');
    expect(result.severity_score).toBe(5);
    expect(result.energy_score).toBe(5);
    expect(result.voice_transcript).toBe('Headache note');
    expect(result.ai_summary).not.toContain('SECRET_INTERNAL_STACK');
  });
});
