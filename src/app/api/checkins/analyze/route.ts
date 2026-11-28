import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/security/guards';
import { analyzeCheckinMedia, PatientClinicalContext } from '@/lib/gemini/checkin-analyzer';
import { MultimodalMediaPart } from '@/lib/gemini/analyzer';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/x-m4a',
]);

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB limit

export async function POST(req: NextRequest) {
  // 1. Strict Authentication Guard
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized: Authentication required to analyze check-in media' },
      { status: 401 }
    );
  }

  // 2. Rate Limiting Defense
  const rateLimit = checkRateLimit(`checkin_analyze_${user.id}`, 30, 60);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Please retry in ${rateLimit.resetInSeconds} seconds.` },
      { status: 429 }
    );
  }

  try {
    const formData = await req.formData();
    const patientId = (formData.get('patient_id') as string | null)?.trim() || '';
    const textNote = (formData.get('text_note') as string | null) || '';
    const autoSave = formData.get('auto_save') === 'true';
    const files = formData.getAll('files') as File[];

    if (!patientId) {
      return NextResponse.json(
        { error: 'patient_id is required.' },
        { status: 400 }
      );
    }

    // Verify patient ownership (owner_id = auth.uid()) and fetch clinical context
    const { data: patient, error: patientErr } = await supabase
      .from('patients')
      .select('id, owner_id, full_name, age, blood_group, conditions, allergies')
      .eq('id', patientId)
      .eq('owner_id', user.id)
      .single();

    if (patientErr || !patient) {
      return NextResponse.json(
        { error: 'Patient profile not found or access denied.' },
        { status: 404 }
      );
    }

    if ((!files || files.length === 0) && textNote.trim().length === 0) {
      return NextResponse.json(
        { error: 'Please record a voice note, attach a file, or enter a note.' },
        { status: 400 }
      );
    }

    const { data: activeMeds } = await supabase
      .from('medications')
      .select('drug_name, dosage, frequency_type')
      .eq('patient_id', patientId)
      .eq('owner_id', user.id)
      .eq('is_active', true);

    const patientContext: PatientClinicalContext = {
      full_name: patient.full_name,
      age: patient.age,
      blood_group: patient.blood_group,
      conditions: patient.conditions || [],
      allergies: patient.allergies || [],
      medications: activeMeds || [],
    };

    const mediaParts: MultimodalMediaPart[] = [];

    // Process files strictly in-memory without persistent binary storage
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds the maximum allowed size of 15MB.` },
          { status: 413 }
        );
      }

      // Normalize mime type (strip codecs parameter like "audio/webm;codecs=opus")
      const baseMime = (file.type || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(baseMime)) {
        return NextResponse.json(
          { error: `File type "${file.type || 'unknown'}" is not supported.` },
          { status: 415 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      mediaParts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType: baseMime,
        },
      });
    }

    const extracted = await analyzeCheckinMedia(mediaParts, textNote, patientContext);

    let savedCheckin = null;
    if (autoSave) {
      const vitals: Record<string, string> = {};
      if (extracted.blood_pressure) vitals.blood_pressure = extracted.blood_pressure;
      if (extracted.blood_glucose) vitals.blood_glucose = extracted.blood_glucose;
      if (extracted.heart_rate) vitals.heart_rate = extracted.heart_rate;

      const todayStr = new Date().toISOString().split('T')[0];

      const { data: inserted, error: insertErr } = await supabase
        .from('condition_checkins')
        .insert({
          patient_id: patientId,
          owner_id: user.id,
          checkin_date: todayStr,
          severity_score: extracted.severity_score,
          energy_score: extracted.energy_score,
          vitals_json: vitals,
          voice_transcript: extracted.voice_transcript,
          ai_summary: extracted.ai_summary,
        })
        .select()
        .single();

      if (insertErr) {
        console.error('Check-in auto-save failed:', insertErr.code || 'UnknownError');
        return NextResponse.json(
          { error: 'Extracted check-in data, but failed to save to database.' },
          { status: 500 }
        );
      }

      savedCheckin = inserted;
    }

    return NextResponse.json({
      success: true,
      extracted,
      saved_checkin: savedCheckin,
    });
  } catch (err) {
    console.error('Check-in analysis route error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Failed to analyze check-in media. Please try again.' },
      { status: 500 }
    );
  }
}
