import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as analyzeRoute } from './prescriptions/analyze/route';
import { POST as pillboxRoute } from './pillbox/events/route';
import { POST as seedRoute } from './seed/route';
import { POST as patientsRoute } from './patients/route';
import { DELETE as patientDeleteRoute, PATCH as patientPatchRoute } from './patients/[id]/route';
import { POST as checkinAnalyzeRoute } from './checkins/analyze/route';
import { PATCH as medicationPatchRoute, DELETE as medicationDeleteRoute } from './medications/[id]/route';
import { GET as briefInsightsGetRoute, POST as briefInsightsRoute } from './brief/insights/route';
import { createClient } from '@/lib/supabase/server';
import { NextRequest } from 'next/server';

const mockInsert = vi.fn();

// Mock Supabase Server Client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: null },
        error: new Error('Auth session missing'),
      }),
    },
    from: vi.fn(() => ({
      insert: mockInsert,
    })),
  })),
}));

describe('API Route Security Guards & Defenses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/prescriptions/analyze', () => {
    it('strictly returns 401 Unauthorized when unauthenticated', async () => {
      const formData = new FormData();
      formData.append('text_note', 'test note');

      const req = new NextRequest('http://localhost:3000/api/prescriptions/analyze', {
        method: 'POST',
        body: formData,
      });

      const res = await analyzeRoute(req);
      expect(res.status).toBe(401);

      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });
  });

  describe('POST /api/pillbox/events', () => {
    it('returns 401 when x-device-secret header is missing', async () => {
      const req = new NextRequest('http://localhost:3000/api/pillbox/events', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          device_id: 'PBX-101',
          patient_id: 'pat-123',
        }),
      });

      const res = await pillboxRoute(req);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('x-device-secret');
    });

    it('returns 401 when x-device-secret header is wrong', async () => {
      const req = new NextRequest('http://localhost:3000/api/pillbox/events', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-device-secret': 'invalid_token_guess',
        },
        body: JSON.stringify({
          device_id: 'PBX-101',
          patient_id: 'pat-123',
        }),
      });

      const res = await pillboxRoute(req);
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/seed', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const res = await seedRoute();
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });
  });

  describe('POST /api/patients', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/patients', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ full_name: 'Test Patient' }),
      });
      const res = await patientsRoute(req);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });

    it('rejects incomplete required fields with 400 and never calls DB insert', async () => {
      vi.mocked(createClient).mockReturnValueOnce({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
            error: null,
          }),
        },
        from: vi.fn(() => ({ insert: mockInsert })),
      } as any);

      const req = new NextRequest('http://localhost:3000/api/patients', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          full_name: 'Incomplete Patient',
          // missing age, emergency contact, and conditions
        }),
      });
      const res = await patientsRoute(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.fieldErrors).toBeDefined();
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /api/patients/[id]', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/patients/pat-1', {
        method: 'DELETE',
      });
      const res = await patientDeleteRoute(req, { params: { id: 'pat-1' } });
      expect(res.status).toBe(401);
    });
  });

  describe('GET & POST /api/brief/insights', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/brief/insights', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patient_id: '11111111-1111-4111-8111-111111111111' }),
      });
      const res = await briefInsightsRoute(req);
      expect(res.status).toBe(401);
    });

    it('returns 404 when patient is not owned by the authenticated user', async () => {
      vi.mocked(createClient).mockReturnValueOnce({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
            error: null,
          }),
        },
        from: vi.fn(() => ({
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        })),
      } as any);

      const req = new NextRequest('http://localhost:3000/api/brief/insights', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patient_id: '11111111-1111-4111-8111-111111111111' }),
      });
      const res = await briefInsightsRoute(req);
      expect(res.status).toBe(404);
    });

    it('returns cached insights on GET and avoids re-calling Gemini on POST when check-in fingerprint is unchanged', async () => {
      const cachedInsightPayload = {
        condition_recovery_summary: 'Stable hypertension recovery.',
        adherence_impact_notes: '95% adherence over 7 days.',
        condition_focused_highlights: [],
        clinician_questions: ['Continue current dosage?'],
        clinical_disclaimer: 'Disclaimer',
      };

      const mockSupabaseForCache = {
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
            error: null,
          }),
        },
        from: vi.fn((table: string) => {
          if (table === 'patients') {
            return {
              select: (cols: string) => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => {
                      if (cols.includes('cached_insights_json')) {
                        return {
                          data: {
                            cached_insights_json: cachedInsightPayload,
                            insights_checkin_fingerprint: 'chk-1:1:2026-11-28T08:00:00Z',
                          },
                          error: null,
                        };
                      }
                      return {
                        data: {
                          id: '11111111-1111-4111-8111-111111111111',
                          full_name: 'Margaret Hughes',
                          age: 68,
                          blood_group: 'O+',
                          conditions: ['Hypertension'],
                          allergies: [],
                        },
                        error: null,
                      };
                    },
                  }),
                }),
              }),
            };
          }
          if (table === 'condition_checkins') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    order: () => ({
                      limit: async () => ({
                        data: [
                          {
                            id: 'chk-1',
                            checkin_date: '2026-11-28',
                            created_at: '2026-11-28T08:00:00Z',
                            severity_score: 3,
                            energy_score: 8,
                          },
                        ],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }),
      } as any;

      vi.mocked(createClient).mockReturnValueOnce(mockSupabaseForCache);
      const getReq = new NextRequest(
        'http://localhost:3000/api/brief/insights?patient_id=11111111-1111-4111-8111-111111111111'
      );
      const getRes = await briefInsightsGetRoute(getReq);
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.isUpToDate).toBe(true);
      expect(getJson.insights.condition_recovery_summary).toBe('Stable hypertension recovery.');

      vi.mocked(createClient).mockReturnValueOnce(mockSupabaseForCache);
      const postReq = new NextRequest('http://localhost:3000/api/brief/insights', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patient_id: '11111111-1111-4111-8111-111111111111' }),
      });
      const postRes = await briefInsightsRoute(postReq);
      expect(postRes.status).toBe(200);
      const postJson = await postRes.json();
      expect(postJson.cached).toBe(true);
      expect(postJson.isUpToDate).toBe(true);
    });
  });

  describe('POST /api/checkins/analyze', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const formData = new FormData();
      formData.append('patient_id', 'pat-123');
      formData.append('text_note', 'Mild headache');

      const req = new NextRequest('http://localhost:3000/api/checkins/analyze', {
        method: 'POST',
        body: formData,
      });
      const res = await checkinAnalyzeRoute(req);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });
  });

  describe('PATCH /api/medications/[id]', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/medications/med-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          drug_name: 'Metformin',
          frequency_type: 'twice_daily',
          meal_timing: 'after_meal',
        }),
      });
      const res = await medicationPatchRoute(req, { params: { id: 'med-1' } });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });
  });

  describe('DELETE /api/medications/[id]', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/medications/med-1', {
        method: 'DELETE',
      });
      const res = await medicationDeleteRoute(req, { params: { id: 'med-1' } });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });
  });

  describe('PATCH /api/patients/[id]', () => {
    it('returns 401 Unauthorized when not logged in', async () => {
      const req = new NextRequest('http://localhost:3000/api/patients/pat-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          breakfast_time: '08:00',
          lunch_time: '13:00',
          dinner_time: '20:00',
          bedtime_time: '22:00',
        }),
      });
      const res = await patientPatchRoute(req, { params: { id: 'pat-1' } });
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toContain('Unauthorized');
    });

    it('rejects invalid HH:MM anchor time with 400', async () => {
      vi.mocked(createClient).mockReturnValueOnce({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
            error: null,
          }),
        },
        from: vi.fn(),
      } as any);

      const req = new NextRequest('http://localhost:3000/api/patients/pat-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          breakfast_time: '8am',
          lunch_time: '13:00',
          dinner_time: '20:00',
          bedtime_time: '22:00',
        }),
      });
      const res = await patientPatchRoute(req, { params: { id: 'pat-1' } });
      expect(res.status).toBe(400);
    });

    it('recalculates active non-SOS medication scheduled_times when recalculate_medications is true', async () => {
      const medUpdates: Array<{ id: string; scheduled_times: string[] }> = [];

      vi.mocked(createClient).mockReturnValueOnce({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
            error: null,
          }),
        },
        from: vi.fn((table: string) => {
          if (table === 'patients') {
            return {
              update: () => ({
                eq: () => ({
                  eq: () => ({
                    select: () => ({
                      single: async () => ({
                        data: {
                          id: 'pat-1',
                          breakfast_time: '09:00',
                          lunch_time: '13:30',
                          dinner_time: '20:30',
                          bedtime_time: '22:30',
                        },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          if (table === 'medications') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    eq: async () => ({
                      data: [
                        {
                          id: 'med-1',
                          frequency_type: 'once_daily',
                          meal_timing: 'after_meal',
                          is_sos: false,
                          scheduled_times: ['08:30'],
                        },
                        {
                          id: 'med-sos',
                          frequency_type: 'as_needed_sos',
                          meal_timing: 'anytime',
                          is_sos: true,
                          scheduled_times: [],
                        },
                      ],
                      error: null,
                    }),
                  }),
                }),
              }),
              update: (payload: { scheduled_times: string[] }) => ({
                eq: (col1: string, val1: string) => ({
                  eq: async () => {
                    if (col1 === 'id') {
                      medUpdates.push({ id: val1, scheduled_times: payload.scheduled_times });
                    }
                    return { error: null };
                  },
                }),
              }),
            };
          }
          if (table === 'dose_logs') {
            return {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    gte: () => ({
                      lt: () => ({
                        order: async () => ({ data: [], error: null }),
                      }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {};
        }),
      } as any);

      const req = new NextRequest('http://localhost:3000/api/patients/pat-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          breakfast_time: '09:00',
          lunch_time: '13:30',
          dinner_time: '20:30',
          bedtime_time: '22:30',
          recalculate_medications: true,
        }),
      });

      const res = await patientPatchRoute(req, { params: { id: 'pat-1' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.recalculatedCount).toBe(1);
      expect(medUpdates).toEqual([{ id: 'med-1', scheduled_times: ['09:30'] }]);
    });
  });
});
