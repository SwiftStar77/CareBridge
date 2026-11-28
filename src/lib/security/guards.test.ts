import { describe, it, expect } from 'vitest';
import {
  sanitizeRedirectPath,
  timingSafeEqualString,
  checkRateLimit,
  sanitizeText,
} from './guards';

describe('Security Guards & Hardening', () => {
  describe('sanitizeRedirectPath (Open Redirect Defense)', () => {
    it('allows valid internal relative paths', () => {
      expect(sanitizeRedirectPath('/dashboard')).toBe('/dashboard');
      expect(sanitizeRedirectPath('/patients/123/schedule')).toBe('/patients/123/schedule');
    });

    it('rejects protocol-relative URLs (//evil.com)', () => {
      expect(sanitizeRedirectPath('//evil.com')).toBe('/dashboard');
      expect(sanitizeRedirectPath('//evil.com/phish')).toBe('/dashboard');
    });

    it('rejects external URLs (http/https/ftp)', () => {
      expect(sanitizeRedirectPath('https://evil.com')).toBe('/dashboard');
      expect(sanitizeRedirectPath('http://attacker.com/steal')).toBe('/dashboard');
    });

    it('rejects javascript: and pseudo-protocols', () => {
      expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/dashboard');
      expect(sanitizeRedirectPath('data:text/html,<script>')).toBe('/dashboard');
    });

    it('handles null, undefined, or empty gracefully', () => {
      expect(sanitizeRedirectPath(null)).toBe('/dashboard');
      expect(sanitizeRedirectPath(undefined)).toBe('/dashboard');
      expect(sanitizeRedirectPath('')).toBe('/dashboard');
    });
  });

  describe('timingSafeEqualString (Timing-Attack Defense)', () => {
    it('returns true for matching strings', () => {
      expect(timingSafeEqualString('secret_token_123', 'secret_token_123')).toBe(true);
    });

    it('returns false for mismatched strings of same length', () => {
      expect(timingSafeEqualString('secret_token_123', 'secret_token_456')).toBe(false);
    });

    it('returns false for mismatched strings of different lengths', () => {
      expect(timingSafeEqualString('secret_token_123', 'secret')).toBe(false);
    });

    it('returns false when either value is null or undefined', () => {
      expect(timingSafeEqualString(null, 'secret')).toBe(false);
      expect(timingSafeEqualString('secret', undefined)).toBe(false);
    });
  });

  describe('checkRateLimit (Sliding Window)', () => {
    it('allows requests within limit and blocks when exceeded', () => {
      const id = 'test-client-ip-' + Date.now();
      const limit = 3;

      expect(checkRateLimit(id, limit, 60).allowed).toBe(true);
      expect(checkRateLimit(id, limit, 60).allowed).toBe(true);
      expect(checkRateLimit(id, limit, 60).allowed).toBe(true);

      const blocked = checkRateLimit(id, limit, 60);
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
    });
  });

  describe('sanitizeText (XSS & Input Sanitization)', () => {
    it('strips angle brackets', () => {
      expect(sanitizeText('<script>alert("xss")</script>Hello')).toBe('scriptalert("xss")/scriptHello');
      expect(sanitizeText('Normal Patient Name')).toBe('Normal Patient Name');
    });
  });
});
