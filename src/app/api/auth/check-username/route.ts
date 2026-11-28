import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/security/guards';
import { UsernameSchema, escapeIlikePattern } from '@/lib/domain/username';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous';
  const rate = checkRateLimit(`check_username_${ip}`, 30, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { available: false, error: `Too many requests. Please try again in ${rate.resetInSeconds} seconds.` },
      { status: 429 }
    );
  }

  let body: { username?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ available: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = UsernameSchema.safeParse(body.username);
  if (!parsed.success) {
    return NextResponse.json(
      {
        available: false,
        error: parsed.error.issues[0]?.message || 'Invalid username format.',
      },
      { status: 400 }
    );
  }

  const cleanUsername = parsed.data;

  try {
    const admin = createAdminClient();
    const { data: existing, error } = await admin
      .from('profiles')
      .select('id')
      .ilike('username', escapeIlikePattern(cleanUsername))
      .limit(1);

    if (error) {
      console.error('Username availability lookup failed:', error.code || 'UnknownCode');
      return NextResponse.json(
        { available: false, error: 'Unable to verify username availability right now.' },
        { status: 500 }
      );
    }

    if (existing && existing.length > 0) {
      return NextResponse.json(
        {
          available: false,
          error: 'Username already exists. Please choose another.',
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ available: true });
  } catch (err) {
    console.error('Username check exception:', err instanceof Error ? err.name : 'UnknownError');
    return NextResponse.json(
      { available: false, error: 'Unable to verify username availability right now.' },
      { status: 500 }
    );
  }
}
