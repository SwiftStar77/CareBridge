import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/security/guards';
import { analyzePrescriptionMedia, MultimodalMediaPart } from '@/lib/gemini/analyzer';
import { RoutineAnchors } from '@/lib/domain/schedule';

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
      { error: 'Unauthorized: Authentication required to analyze prescriptions' },
      { status: 401 }
    );
  }

  // 2. Rate Limiting Defense (30 requests/min per authenticated user)
  const rateLimit = checkRateLimit(`analyze_${user.id}`, 30, 60);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Please retry in ${rateLimit.resetInSeconds} seconds.` },
      { status: 429 }
    );
  }

  try {
    const formData = await req.formData();
    const patientId = formData.get('patient_id') as string | null;
    const textNote = (formData.get('text_note') as string | null) || '';
    const files = formData.getAll('files') as File[];

    if ((!files || files.length === 0) && textNote.trim().length === 0) {
      return NextResponse.json(
        { error: 'At least one prescription photo, strip photo, PDF, audio recording, or note is required.' },
        { status: 400 }
      );
    }

    // Retrieve patient routine anchors if patient_id is supplied
    let anchors: RoutineAnchors | undefined;
    if (patientId) {
      const { data: patient } = await supabase
        .from('patients')
        .select('breakfast_time, lunch_time, dinner_time, bedtime_time, owner_id')
        .eq('id', patientId)
        .eq('owner_id', user.id) // Enforce ownership
        .single();

      if (patient) {
        anchors = {
          breakfast_time: patient.breakfast_time,
          lunch_time: patient.lunch_time,
          dinner_time: patient.dinner_time,
          bedtime_time: patient.bedtime_time,
        };
      }
    }

    const mediaParts: MultimodalMediaPart[] = [];

    // Process files strictly in-memory without persistent binary storage
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds the maximum allowed size of 15MB.` },
          { status: 413 }
        );
      }

      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        return NextResponse.json(
          { error: `File type "${file.type}" is not supported.` },
          { status: 415 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      mediaParts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType: file.type,
        },
      });
    }

    const analysis = await analyzePrescriptionMedia(mediaParts, textNote, anchors);

    return NextResponse.json({
      success: true,
      analysis,
    });
  } catch (err) {
    console.error('Prescription analysis route error:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { error: 'Failed to process prescription media. Please try again.' },
      { status: 500 }
    );
  }
}
