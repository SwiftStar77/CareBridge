import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { calculateScheduledTimes } from '@/lib/domain/schedule';
import { migrateTodayDoseLogsForMedication } from '@/lib/supabase/dose-migration';

export const runtime = 'nodejs';

const TIME_REGEX = /^\d{2}:\d{2}$/;

const MedicationUpdateSchema = z.object({
  drug_name: z.string().trim().min(1, 'Drug name is required').max(120),
  dosage: z.string().trim().max(80).nullable().optional(),
  frequency_type: z.enum([
    'once_daily',
    'twice_daily',
    'thrice_daily',
    'four_times_daily',
    'as_needed_sos',
    'custom',
  ]),
  meal_timing: z.enum([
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
  ]),
  scheduled_times: z.array(z.string().regex(TIME_REGEX, 'Times must be HH:MM')).optional(),
  verification_status: z.enum(['VERIFIED', 'NEEDS_REVIEW']).optional(),
  verification_reason: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to update medications' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = MedicationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid medication fields' },
      { status: 400 }
    );
  }

  const medicationId = params.id;

  // Verify medication exists and belongs to the authenticated user
  const { data: existingMed, error: fetchErr } = await supabase
    .from('medications')
    .select('id, patient_id, owner_id')
    .eq('id', medicationId)
    .eq('owner_id', user.id)
    .single();

  if (fetchErr || !existingMed) {
    return NextResponse.json(
      { error: 'Medication not found or access denied' },
      { status: 404 }
    );
  }

  // Fetch patient routine anchors to recompute scheduled_times deterministically
  const { data: patient } = await supabase
    .from('patients')
    .select('breakfast_time, lunch_time, dinner_time, bedtime_time, timezone')
    .eq('id', existingMed.patient_id)
    .eq('owner_id', user.id)
    .single();

  const input = parsed.data;
  const isSos = input.frequency_type === 'as_needed_sos';
  const scheduledTimes = isSos
    ? []
    : input.scheduled_times && input.scheduled_times.length > 0
    ? [...input.scheduled_times].sort()
    : calculateScheduledTimes(
        input.frequency_type,
        input.meal_timing,
        patient
          ? {
              breakfast_time: patient.breakfast_time,
              lunch_time: patient.lunch_time,
              dinner_time: patient.dinner_time,
              bedtime_time: patient.bedtime_time,
            }
          : undefined
      );

  const { data: updated, error: updateErr } = await supabase
    .from('medications')
    .update({
      drug_name: input.drug_name,
      dosage: input.dosage?.trim() || null,
      frequency_type: input.frequency_type,
      meal_timing: input.meal_timing,
      is_sos: isSos,
      scheduled_times: scheduledTimes,
      verification_status: input.verification_status ?? 'VERIFIED',
      verification_reason: input.verification_reason?.trim() || null,
    })
    .eq('id', medicationId)
    .eq('owner_id', user.id)
    .select()
    .single();

  if (updateErr || !updated) {
    console.error('Medication update failed:', updateErr?.code || 'UnknownError');
    return NextResponse.json(
      { error: 'Failed to update medication record.' },
      { status: 500 }
    );
  }

  await migrateTodayDoseLogsForMedication(supabase, user.id, medicationId, scheduledTimes, patient?.timezone || 'UTC');

  return NextResponse.json({
    success: true,
    medication: updated,
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to delete medications' },
      { status: 401 }
    );
  }

  const medicationId = params.id?.trim();
  if (!medicationId) {
    return NextResponse.json({ error: 'Medication ID is required' }, { status: 400 });
  }

  // Verify medication exists and belongs to the authenticated user
  const { data: existing, error: fetchErr } = await supabase
    .from('medications')
    .select('id, owner_id')
    .eq('id', medicationId)
    .eq('owner_id', user.id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json(
      { error: 'Medication not found or access denied' },
      { status: 404 }
    );
  }

  const { error: deleteErr } = await supabase
    .from('medications')
    .delete()
    .eq('id', medicationId)
    .eq('owner_id', user.id);

  if (deleteErr) {
    console.error('Medication delete failed:', deleteErr.code || 'UnknownError');
    return NextResponse.json(
      { error: 'Failed to delete medication record.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, deletedId: medicationId });
}
