import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { calculateScheduledTimes } from '@/lib/domain/schedule';
import { migrateTodayDoseLogsForMedication } from '@/lib/supabase/dose-migration';

export const runtime = 'nodejs';

const TIME_REGEX = /^\d{2}:\d{2}$/;

const RoutineAnchorsSchema = z.object({
  breakfast_time: z.string().regex(TIME_REGEX, 'breakfast_time must be HH:MM'),
  lunch_time: z.string().regex(TIME_REGEX, 'lunch_time must be HH:MM'),
  dinner_time: z.string().regex(TIME_REGEX, 'dinner_time must be HH:MM'),
  bedtime_time: z.string().regex(TIME_REGEX, 'bedtime_time must be HH:MM'),
  recalculate_medications: z.boolean().optional().default(false),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to update patient anchors' },
      { status: 401 }
    );
  }

  const patientId = params.id?.trim();
  if (!patientId) {
    return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = RoutineAnchorsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid anchor time fields' },
      { status: 400 }
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from('patients')
    .update({
      breakfast_time: parsed.data.breakfast_time,
      lunch_time: parsed.data.lunch_time,
      dinner_time: parsed.data.dinner_time,
      bedtime_time: parsed.data.bedtime_time,
    })
    .eq('id', patientId)
    .eq('owner_id', user.id)
    .select()
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: 'Failed to update patient routine anchors.' },
      { status: 500 }
    );
  }

  let recalculatedCount = 0;

  if (parsed.data.recalculate_medications) {
    const { data: activeMeds, error: medsErr } = await supabase
      .from('medications')
      .select('id, frequency_type, meal_timing, is_sos, scheduled_times')
      .eq('patient_id', patientId)
      .eq('owner_id', user.id)
      .eq('is_active', true);

    if (!medsErr && activeMeds) {
      const anchors = {
        breakfast_time: parsed.data.breakfast_time,
        lunch_time: parsed.data.lunch_time,
        dinner_time: parsed.data.dinner_time,
        bedtime_time: parsed.data.bedtime_time,
      };

      for (const med of activeMeds) {
        if (med.is_sos || med.frequency_type === 'as_needed_sos') {
          continue;
        }
        const nextTimes = calculateScheduledTimes(
          med.frequency_type,
          med.meal_timing,
          anchors,
          med.scheduled_times || undefined
        );
        const { error: medUpdateErr } = await supabase
          .from('medications')
          .update({ scheduled_times: nextTimes })
          .eq('id', med.id)
          .eq('owner_id', user.id);

        if (!medUpdateErr) {
          await migrateTodayDoseLogsForMedication(supabase, user.id, med.id, nextTimes, updated.timezone || 'UTC');
          recalculatedCount += 1;
        }
      }
    }
  }

  return NextResponse.json({
    success: true,
    patient: updated,
    recalculatedCount,
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to delete a patient profile' },
      { status: 401 }
    );
  }

  const patientId = params.id?.trim();
  if (!patientId) {
    return NextResponse.json({ error: 'Patient ID is required' }, { status: 400 });
  }

  try {
    const { data: deleted, error: deleteErr } = await supabase
      .from('patients')
      .delete()
      .eq('id', patientId)
      .eq('owner_id', user.id)
      .select('id')
      .single();

    if (deleteErr) {
      if (deleteErr.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Patient profile not found or access denied.' },
          { status: 404 }
        );
      }
      console.error('Delete patient failed:', deleteErr.code || 'UnknownError');
      return NextResponse.json(
        { error: 'Unable to delete patient profile. Please try again.' },
        { status: 500 }
      );
    }

    if (!deleted) {
      return NextResponse.json(
        { error: 'Patient profile not found or access denied.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, deletedId: deleted.id });
  } catch (err) {
    console.error('Delete patient exception:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Unexpected error while deleting patient profile.' },
      { status: 500 }
    );
  }
}
