import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ensureUserProfile } from '@/lib/supabase/profile';
import { PatientInputSchema, formatEmergencyContact } from '@/lib/domain/patient';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Sign in required to create a patient profile' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = PatientInputSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Please complete all required patient fields.',
        fieldErrors,
      },
      { status: 400 }
    );
  }

  const profileCheck = await ensureUserProfile(supabase, user);
  if (!profileCheck.ok) {
    return NextResponse.json({ error: profileCheck.error }, { status: 500 });
  }

  const input = parsed.data;
  const combinedEmergency = formatEmergencyContact(
    {
      emergency_contact_name: input.emergency_contact_name,
      emergency_contact_phone: input.emergency_contact_phone,
    },
    ''
  );

  try {
    const { data: patient, error: insertErr } = await supabase
      .from('patients')
      .insert({
        owner_id: user.id,
        full_name: input.full_name,
        age: input.age,
        blood_group: input.blood_group,
        allergies: input.allergies,
        conditions: input.conditions,
        emergency_contact_name: input.emergency_contact_name,
        emergency_contact_phone: input.emergency_contact_phone,
        emergency_contact: combinedEmergency || null,
        breakfast_time: input.breakfast_time,
        lunch_time: input.lunch_time,
        dinner_time: input.dinner_time,
        bedtime_time: input.bedtime_time,
        timezone: input.timezone,
        pillbox_device_id: input.pillbox_device_id || null,
      })
      .select()
      .single();

    if (insertErr || !patient) {
      console.error('Create patient failed:', insertErr?.code || 'UnknownError');
      return NextResponse.json(
        { error: 'Unable to save patient profile. Please verify your details and try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, patient }, { status: 201 });
  } catch (err) {
    console.error('Create patient exception:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Unexpected error while saving patient profile.' },
      { status: 500 }
    );
  }
}
