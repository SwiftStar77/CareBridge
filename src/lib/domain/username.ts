import { z } from 'zod';

export const USERNAME_REGEX = /^[A-Za-z0-9_]{3,24}$/;

export const UsernameSchema = z
  .string({ required_error: 'Username is required' })
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be 24 characters or fewer')
  .regex(USERNAME_REGEX, 'Username can only contain letters, numbers, and underscores');

/**
 * Escapes SQL LIKE/ILIKE wildcards (% and _) so literal underscores in usernames
 * do not act as single-character wildcards during case-insensitive lookup.
 */
export function escapeIlikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

export function deriveFallbackUsername(userId: string): string {
  const cleaned = userId.replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'member';
  return `user_${cleaned}`;
}
