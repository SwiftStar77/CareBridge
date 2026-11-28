import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

const mockGetUser = vi.fn();
const mockAdminIlike = vi.fn();
const mockSupabaseFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockSupabaseFrom,
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        ilike: mockAdminIlike,
      })),
    })),
  })),
}));

import HomePage from './page';
import DashboardPage from './dashboard/page';
import { POST as checkUsernameRoute } from './api/auth/check-username/route';

describe('Auth Routing & Unique Username Checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated /dashboard requests to /login', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('Session missing'),
    });

    await expect(DashboardPage()).rejects.toThrow('NEXT_REDIRECT:/login');
    expect(mockRedirect).toHaveBeenCalledWith('/login');
  });

  it('redirects authenticated / requests to /dashboard', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
      error: null,
    });

    await expect(HomePage()).rejects.toThrow('NEXT_REDIRECT:/dashboard');
    expect(mockRedirect).toHaveBeenCalledWith('/dashboard');
  });

  it('rejects case-insensitive duplicate usernames in POST /api/auth/check-username', async () => {
    mockAdminIlike.mockReturnValueOnce({
      limit: vi.fn().mockResolvedValueOnce({
        data: [{ id: 'existing-user-id' }],
        error: null,
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/auth/check-username', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'Sarah_Miller' }),
    });

    const res = await checkUsernameRoute(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.available).toBe(false);
    expect(json.error).toBe('Username already exists. Please choose another.');
  });

  it('approves available valid usernames in POST /api/auth/check-username', async () => {
    mockAdminIlike.mockReturnValueOnce({
      limit: vi.fn().mockResolvedValueOnce({
        data: [],
        error: null,
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/auth/check-username', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'unique_caregiver_01' }),
    });

    const res = await checkUsernameRoute(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.available).toBe(true);
  });
});
