import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/security/guards';
import { calculateAdherenceRate } from '@/lib/domain/metrics';
import { generatePersonalizedClinicalInsights } from '@/lib/gemini/brief-analyzer';
import { computeCheckinFingerprint } from '@/lib/domain/insights-cache';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PatientIdSchema = z.string().trim().uuid('Invalid patient_id format');

async function loadOwnedPatientAndCache(supabase: any, patientId: string, userId: string) {
  const { data: patient, error: patientErr } = await supabase
    .from('patients')
    .select('id, full_name, age, blood_group, conditions, allergies')
    .eq('id', patientId)
    .eq('owner_id', userId)
    .maybeSingle();

  if (patientErr) {
    console.error('Patient lookup failed in /api/brief/insights:', patientErr.code || 'UnknownError');
    return { errorStatus: 500 as const, errorMsg: 'Unable to load patient profile.' };
  }

  if (!patient) {
    return { errorStatus: 404 as const, errorMsg: 'Patient profile not found or access denied.' };
  }

  // Safely read cached insights columns (graceful fallback if migration is pending)
  let cachedInsights: any = null;
  let cachedFingerprint: string | null = null;
  const { data: cacheRow, error: cacheErr } = await supabase
    .from('patients')
    .select('cached_insights_json, insights_checkin_fingerprint')
    .eq('id', patientId)
    .eq('owner_id', userId)
    .maybeSingle();

  if (!cacheErr && cacheRow) {
    cachedInsights = cacheRow.cached_insights_json ?? null;
    cachedFingerprint = cacheRow.insights_checkin_fingerprint ?? null;
  }

  return { patient, cachedInsights, cachedFingerprint };
}

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to view clinical insights' },
      { status: 401 }
    );
  }

  const rawId = req.nextUrl.searchParams.get('patient_id') || '';
  const idParsed = PatientIdSchema.safeParse(rawId);
  if (!idParsed.success) {
    return NextResponse.json(
      { error: idParsed.error.issues[0]?.message || 'patient_id is required' },
      { status: 400 }
    );
  }
  const patientId = idParsed.data;

  const lookup = await loadOwnedPatientAndCache(supabase, patientId, user.id);
  if ('errorStatus' in lookup) {
    return NextResponse.json({ error: lookup.errorMsg }, { status: lookup.errorStatus });
  }

  const { data: checkins } = await supabase
    .from('condition_checkins')
    .select('id, checkin_date, created_at')
    .eq('patient_id', patientId)
    .eq('owner_id', user.id)
    .order('checkin_date', { ascending: false })
    .limit(20);

  const currentFingerprint = computeCheckinFingerprint(checkins || []);
  const isUpToDate = Boolean(
    lookup.cachedInsights && lookup.cachedFingerprint === currentFingerprint
  );

  return NextResponse.json({
    success: true,
    insights: lookup.cachedInsights,
    isUpToDate,
    checkinFingerprint: currentFingerprint,
  });
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to generate clinical insights' },
      { status: 401 }
    );
  }

  const rateLimit = checkRateLimit(`brief_insights_${user.id}`, 20, 60);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Please retry in ${rateLimit.resetInSeconds} seconds.` },
      { status: 429 }
    );
  }

  let body: { patient_id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const idParsed = PatientIdSchema.safeParse(body.patient_id || '');
  if (!idParsed.success) {
    return NextResponse.json(
      { error: idParsed.error.issues[0]?.message || 'patient_id is required' },
      { status: 400 }
    );
  }
  const patientId = idParsed.data;

  const lookup = await loadOwnedPatientAndCache(supabase, patientId, user.id);
  if ('errorStatus' in lookup) {
    return NextResponse.json({ error: lookup.errorMsg }, { status: lookup.errorStatus });
  }
  const { patient, cachedInsights, cachedFingerprint } = lookup;

  const [{ data: meds }, { data: checkins }, { data: doses }] = await Promise.all([
    supabase
      .from('medications')
      .select('drug_name, dosage, frequency_type, meal_timing, verification_status')
      .eq('patient_id', patientId)
      .eq('owner_id', user.id),
    supabase
      .from('condition_checkins')
      .select('id, checkin_date, severity_score, energy_score, vitals_json, voice_transcript, created_at')
      .eq('patient_id', patientId)
      .eq('owner_id', user.id)
      .order('checkin_date', { ascending: false })
      .limit(10),
    supabase
      .from('dose_logs')
      .select('scheduled_for, status')
      .eq('patient_id', patientId)
      .eq('owner_id', user.id),
  ]);

  const currentFingerprint = computeCheckinFingerprint(checkins || []);

  // Return cached insights without re-querying Gemini if no new check-in has been logged
  if (cachedInsights && cachedFingerprint === currentFingerprint) {
    return NextResponse.json({
      success: true,
      insights: cachedInsights,
      cached: true,
      isUpToDate: true,
      checkinFingerprint: currentFingerprint,
    });
  }

  const doseRecords = (doses || []).map((d: any) => ({
    scheduled_for: d.scheduled_for,
    status: d.status as 'TAKEN' | 'SNOOZED' | 'MISSED',
  }));

  const adherence7 = calculateAdherenceRate(doseRecords, 7);
  const adherence30 = calculateAdherenceRate(doseRecords, 30);

  const insights = await generatePersonalizedClinicalInsights({
    patient: {
      full_name: patient.full_name,
      age: patient.age,
      blood_group: patient.blood_group,
      conditions: patient.conditions || [],
      allergies: patient.allergies || [],
    },
    medications: meds || [],
    adherenceSummary: {
      adherence7Pct: adherence7.adherencePercentage,
      adherence30Pct: adherence30.adherencePercentage,
      missedCount7: adherence7.missedCount,
      takenCount7: adherence7.takenCount,
      totalScheduled7: adherence7.totalScheduled,
    },
    checkins: checkins || [],
  });

  // Persist generated insights and fingerprint so Tracker and Doctor Brief share them
  await supabase
    .from('patients')
    .update({
      cached_insights_json: insights,
      insights_checkin_fingerprint: currentFingerprint,
      insights_generated_at: new Date().toISOString(),
    })
    .eq('id', patientId)
    .eq('owner_id', user.id);

  return NextResponse.json({
    success: true,
    insights,
    cached: false,
    isUpToDate: true,
    checkinFingerprint: currentFingerprint,
  });
}
