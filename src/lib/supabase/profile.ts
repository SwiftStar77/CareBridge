import type { SupabaseClient, User } from '@supabase/supabase-js';
import { UsernameSchema, deriveFallbackUsername } from '@/lib/domain/username';

/**
 * Idempotently ensures a matching row exists in public.profiles for the authenticated user.
 * Prevents foreign-key or permission issues if a user was created before the auth trigger existed.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient,
  user: Pick<User, 'id' | 'email' | 'user_metadata'>
): Promise<{ ok: boolean; error?: string }> {
  const rawUsername =
    typeof user.user_metadata?.username === 'string' ? user.user_metadata.username.trim() : '';
  const usernameCheck = UsernameSchema.safeParse(rawUsername);
  const username = usernameCheck.success
    ? usernameCheck.data
    : deriveFallbackUsername(user.id);

  const fullName =
    (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    username;

  const { error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        full_name: fullName,
        username,
      },
      {
        onConflict: 'id',
        ignoreDuplicates: true,
      }
    );

  if (error) {
    console.error('Failed to ensure user profile:', error.code || 'UnknownCode');
    return { ok: false, error: 'Unable to initialize caregiver profile.' };
  }

  return { ok: true };
}
