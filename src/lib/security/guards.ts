import crypto from 'crypto';

/**
 * Validates that a redirect path is strictly an internal relative path,
 * preventing open redirect attacks (e.g. `//evil.com`, `javascript:`, `http://`).
 */
export function sanitizeRedirectPath(path: string | null | undefined, fallback: string = '/dashboard'): string {
  if (!path || typeof path !== 'string') {
    return fallback;
  }

  const trimmed = path.trim();

  // Must begin with a single '/' and not '//' or '/\'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  // Reject protocols or pseudo-protocols
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || /[\r\n]/.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}

/**
 * Constant-time / timing-safe string comparison to protect against timing attacks
 * on API keys, pillbox device tokens, and webhook secrets.
 */
export function timingSafeEqualString(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');

  if (bufA.length !== bufB.length) {
    // Prevent length timing leak while still returning false
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }

  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Simple, efficient sliding-window in-memory rate limiter for serverless/Next.js API routes
 */
interface RateLimitRecord {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitRecord>();

export function checkRateLimit(
  identifier: string,
  limit: number = 30,
  windowSeconds: number = 60
): { allowed: boolean; remaining: number; resetInSeconds: number } {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const cutoff = now - windowMs;

  let record = rateLimitStore.get(identifier);
  if (!record) {
    record = { timestamps: [] };
    rateLimitStore.set(identifier, record);
  }

  // Remove timestamps outside the sliding window
  record.timestamps = record.timestamps.filter((ts) => ts > cutoff);

  if (record.timestamps.length >= limit) {
    const oldest = record.timestamps[0];
    const resetInSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      resetInSeconds,
    };
  }

  record.timestamps.push(now);
  return {
    allowed: true,
    remaining: limit - record.timestamps.length,
    resetInSeconds: windowSeconds,
  };
}

/**
 * Sanitizes plain text input by stripping dangerous tags/entities
 */
export function sanitizeText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/[<>]/g, '')
    .trim();
}
