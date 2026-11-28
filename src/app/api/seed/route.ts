import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ensureUserProfile } from '@/lib/supabase/profile';
import {
  SAMPLE_PATIENT,
  SAMPLE_MEDICATIONS,
  generateSampleHistoricalData,
} from '@/lib/domain/sample-data';

export const runtime = 'nodejs';

export async function POST() {
  const supabase = createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to seed sample data' },
      { status: 401 }
    );
  }

  try {
    // Ensure authenticated user's profile row exists before seeding
    const profileResult = await ensureUserProfile(supabase, user);
    if (!profileResult.ok) {
      return NextResponse.json(
        { error: profileResult.error || 'Unable to initialize caregiver profile.' },
        { status: 500 }
      );
    }

    // 1. Create Sample Patient owned by auth.uid()
    const { data: patient, error: pErr } = await supabase
      .from('patients')
      .insert({
        owner_id: user.id,
        ...SAMPLE_PATIENT,
      })
      .select()
      .single();

    if (pErr || !patient) {
      console.error('Seed patient error:', pErr?.code || 'UnknownError');
      return NextResponse.json(
        { error: 'Unable to create sample patient profile.' },
        { status: 500 }
      );
    }

    // 2. Create Sample Prescription
    const { data: prescription, error: rxErr } = await supabase
      .from('prescriptions')
      .insert({
        patient_id: patient.id,
        owner_id: user.id,
        voice_transcript:
          'Dr. Evans: Continue Metformin 500mg twice daily with meals. Monitor blood pressure closely with Lisinopril.',
        ai_summary: 'Comprehensive chronic disease regimen for diabetes and hypertension management.',
        interaction_warnings: ['Ensure regular kidney function and HbA1c screening.'],
      })
      .select()
      .single();

    if (rxErr) {
      console.error('Seed prescription error:', rxErr.code || 'UnknownError');
    }

    // 3. Create Sample Medications
    const medInserts = SAMPLE_MEDICATIONS.map((med) => ({
      patient_id: patient.id,
      prescription_id: prescription?.id || null,
      owner_id: user.id,
      ...med,
    }));

    const { data: insertedMeds, error: medErr } = await supabase
      .from('medications')
      .insert(medInserts)
      .select();

    if (medErr || !insertedMeds) {
      console.error('Seed medications error:', medErr?.code || 'UnknownError');
      return NextResponse.json(
        { error: 'Unable to seed sample medications.' },
        { status: 500 }
      );
    }

    // 4. Seed Past 7 Days Dose Logs
    const activeMeds = insertedMeds.filter((m) => m.is_active && !m.is_sos);
    const doseLogs = [];

    for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
      const dayDate = new Date();
      dayDate.setDate(dayDate.getDate() - dayOffset);
      const dateStr = dayDate.toISOString().split('T')[0];

      for (const med of activeMeds) {
        for (const timeStr of med.scheduled_times) {
          const scheduledIso = `${dateStr}T${timeStr}:00.000Z`;
          let status: 'TAKEN' | 'SNOOZED' | 'MISSED' = 'TAKEN';
          if (dayOffset === 3 && timeStr === '20:00') {
            status = 'MISSED';
          } else if (dayOffset === 1 && timeStr === '08:30') {
            status = 'SNOOZED';
          }

          doseLogs.push({
            medication_id: med.id,
            patient_id: patient.id,
            owner_id: user.id,
            scheduled_for: scheduledIso,
            actioned_at: scheduledIso,
            status,
            source: 'WEB_APP',
          });
        }
      }
    }

    if (doseLogs.length > 0) {
      const { error: logErr } = await supabase.from('dose_logs').insert(doseLogs);
      if (logErr) {
        console.error('Seed dose logs error:', logErr.code || 'UnknownError');
      }
    }

    // 5. Seed Condition Check-ins
    const { checkins } = generateSampleHistoricalData();
    const checkinInserts = checkins.map((c) => ({
      patient_id: patient.id,
      owner_id: user.id,
      ...c,
    }));

    const { error: checkinErr } = await supabase.from('condition_checkins').insert(checkinInserts);
    if (checkinErr) {
      console.error('Seed checkins error:', checkinErr.code || 'UnknownError');
    }

    return NextResponse.json({
      success: true,
      message: 'Sample patient data seeded successfully',
      patient_id: patient.id,
    });
  } catch (err) {
    console.error('Seed exception:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Unable to seed sample patient data. Please try again.' },
      { status: 500 }
    );
  }
}
