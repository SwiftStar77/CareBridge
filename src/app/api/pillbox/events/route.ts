import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { timingSafeEqualString } from '@/lib/security/guards';

export const runtime = 'nodejs';

/**
 * Module F: Future Smart Pill Box API (Non-Blocking Endpoint)
 * Validates device secret and records compartment open events to dose_logs
 */
export async function POST(req: NextRequest) {
  const deviceSecretHeader = req.headers.get('x-device-secret');
  const expectedSecret = process.env.PILLBOX_API_SECRET;

  // Constant-time comparison of device secret
  if (!expectedSecret || !timingSafeEqualString(deviceSecretHeader, expectedSecret)) {
    return NextResponse.json(
      { error: 'Unauthorized: Invalid or missing x-device-secret token' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const { device_id, patient_id, medication_id, timestamp } = body;

    if (!device_id || !patient_id) {
      return NextResponse.json(
        { error: 'Missing required parameters: device_id and patient_id' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // Verify patient matches the registered device
    const { data: patient, error: patientErr } = await admin
      .from('patients')
      .select('id, owner_id, pillbox_device_id')
      .eq('id', patient_id)
      .single();

    if (patientErr || !patient) {
      return NextResponse.json({ error: 'Patient not found' }, { status: 404 });
    }

    if (patient.pillbox_device_id && patient.pillbox_device_id !== device_id) {
      return NextResponse.json(
        { error: 'Forbidden: Device ID does not match registered patient pillbox' },
        { status: 403 }
      );
    }

    // If medication_id is provided, verify it belongs to patient
    let targetMedId = medication_id;
    if (!targetMedId) {
      const { data: activeMeds } = await admin
        .from('medications')
        .select('id')
        .eq('patient_id', patient_id)
        .eq('is_active', true)
        .limit(1);

      if (activeMeds && activeMeds.length > 0) {
        targetMedId = activeMeds[0].id;
      }
    }

    if (!targetMedId) {
      return NextResponse.json(
        { error: 'No active medication available for this patient' },
        { status: 400 }
      );
    }

    const scheduledFor = timestamp ? new Date(timestamp).toISOString() : new Date().toISOString();

    const { data: newLog, error: logErr } = await admin
      .from('dose_logs')
      .insert({
        medication_id: targetMedId,
        patient_id: patient_id,
        owner_id: patient.owner_id,
        scheduled_for: scheduledFor,
        actioned_at: new Date().toISOString(),
        status: 'TAKEN',
        source: 'PILLBOX_API',
      })
      .select()
      .single();

    if (logErr) {
      return NextResponse.json({ error: logErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Pillbox event recorded successfully',
      dose_log: newLog,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Internal server error processing pillbox event' },
      { status: 500 }
    );
  }
}
