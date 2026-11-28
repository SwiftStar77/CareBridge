import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { SeedSampleButton } from './SeedSampleButton';
import { Navbar } from './Navbar';
import { SymptomTrendChart } from './SymptomTrendChart';
import { DashboardPatientsView } from './DashboardPatientsView';
import LoginPage from '../app/login/page';
import MultimodalIntakePage from '../app/patients/[id]/intake/page';
import DoctorVisitBriefPage from '../app/patients/[id]/brief/page';
import SchedulePage from '../app/patients/[id]/schedule/page';
import { AlertsProvider } from './AlertsProvider';

// Mock next/navigation with stable object references
const mockParams = { id: 'pat-1' };
const mockRouter = {
  push: vi.fn(),
  refresh: vi.fn(),
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useParams: () => mockParams,
  useRouter: () => mockRouter,
}));

// Mock supabase client with stable reference to avoid useEffect re-trigger loops
const mockSupabaseClient = {
  auth: {
    signOut: vi.fn().mockResolvedValue({ error: null }),
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
    }),
  },
  from: () => ({
    select: () => ({
      eq: () => ({
        order: () => Promise.resolve({ data: [] }),
        single: () => Promise.resolve({ data: { id: 'pat-1', full_name: 'Margaret Hughes' } }),
      }),
    }),
  }),
};

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockSupabaseClient,
}));

describe('UI Components', () => {
  describe('SeedSampleButton', () => {
    it('renders with accessible label and text', () => {
      render(<SeedSampleButton />);
      const btn = screen.getByRole('button', { name: /seed sample patient dataset/i });
      expect(btn).toBeInTheDocument();
      expect(screen.getByText('Sample Data Preview')).toBeInTheDocument();
    });
  });

  describe('Navbar', () => {
    it('renders CareBridge logo, userDisplayName (not email), and navigation landmarks', () => {
      render(
        <Navbar
          currentPatientId="pat-1"
          patients={[{ id: 'pat-1', full_name: 'Margaret Hughes' }]}
          userDisplayName="Sarah Miller"
        />
      );

      expect(screen.getByText('CareBridge')).toBeInTheDocument();
      expect(screen.getByTestId('navbar-user-name')).toHaveTextContent('Sarah Miller');
      expect(screen.queryByText(/@/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /sign out of carebridge/i })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
    });

    it('keeps all primary navigation links and patient switcher visible on dashboard when patients exist', () => {
      render(
        <Navbar
          patients={[
            { id: 'pat-1', full_name: 'Margaret Hughes' },
            { id: 'pat-2', full_name: 'Arthur Pendelton' },
          ]}
          userDisplayName="Sarah Miller"
        />
      );

      expect(screen.getAllByText('Capture Intake').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Dose Schedule').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Condition Tracker').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Doctor Brief').length).toBeGreaterThan(0);
      expect(screen.getAllByLabelText(/switch patient profile/i).length).toBeGreaterThan(0);
      expect(screen.queryByRole('link', { name: /add new patient/i })).not.toBeInTheDocument();
    });
  });

  describe('SymptomTrendChart', () => {
    it('renders interactive chart container with check-in data', () => {
      render(
        <SymptomTrendChart
          checkins={[
            {
              checkin_date: '2026-11-25',
              severity_score: 7,
              energy_score: 4,
              vitals_json: { blood_pressure: '130/85' },
              voice_transcript: 'Fatigue in morning',
            },
            {
              checkin_date: '2026-11-27',
              severity_score: 4,
              energy_score: 7,
            },
          ]}
        />
      );

      expect(screen.getByTestId('symptom-trend-chart')).toBeInTheDocument();
    });
  });

  describe('LoginPage', () => {
    it('renders email input, password input, and Sign In button', () => {
      render(<LoginPage />);
      expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /sign in/i }).length).toBe(2);
    });

    it('toggles password visibility when eye button is clicked', () => {
      render(<LoginPage />);
      const pwdInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
      expect(pwdInput.type).toBe('password');
      fireEvent.click(screen.getByRole('button', { name: /show password/i }));
      expect(pwdInput.type).toBe('text');
      expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument();
    });

    it('renders password strength indicator and required username field in sign-up mode', () => {
      render(<LoginPage />);
      fireEvent.click(screen.getByRole('button', { name: /sign up/i }));
      expect(screen.getByLabelText(/^username$/i)).toBeInTheDocument();
      const pwdInput = screen.getByLabelText(/^password$/i);
      fireEvent.change(pwdInput, { target: { value: 'StrongP@ss123' } });
      expect(screen.getByText(/very strong/i)).toBeInTheDocument();
    });

    it('renders forgot password link in sign-in mode and switches to reset view', () => {
      render(<LoginPage />);
      const forgotBtn = screen.getByRole('button', { name: /forgot password/i });
      expect(forgotBtn).toBeInTheDocument();
      fireEvent.click(forgotBtn);
      expect(screen.getByRole('button', { name: /send reset link/i })).toBeInTheDocument();
    });
  });

  describe('MultimodalIntakePage Camera Lifecycle', () => {
    const stopMock = vi.fn();
    const getUserMediaMock = vi.fn();

    beforeEach(() => {
      stopMock.mockClear();
      getUserMediaMock.mockReset();
      getUserMediaMock.mockResolvedValue({
        getTracks: () => [{ stop: stopMock }],
      });
      Object.defineProperty(navigator, 'mediaDevices', {
        writable: true,
        value: { getUserMedia: getUserMediaMock },
      });
    });

    it('does not activate camera on mount and stops all tracks when switching tabs or unmounting', async () => {
      const { unmount } = render(<MultimodalIntakePage />);

      // Camera must remain off on initial mount
      expect(getUserMediaMock).not.toHaveBeenCalled();
      expect(screen.getByText('Camera Off')).toBeInTheDocument();

      // Activating Live Camera tab requests camera
      fireEvent.click(screen.getByRole('button', { name: /live camera/i }));
      await waitFor(() => {
        expect(getUserMediaMock).toHaveBeenCalledTimes(1);
        expect(screen.getByText('Camera Active')).toBeInTheDocument();
      });

      // Switching to Voice Note stops all camera tracks immediately
      fireEvent.click(screen.getByRole('button', { name: /voice note/i }));
      await waitFor(() => {
        expect(stopMock).toHaveBeenCalled();
        expect(screen.getByText('Camera Off')).toBeInTheDocument();
      });

      // Re-activating Live Camera and unmounting also stops tracks
      fireEvent.click(screen.getByRole('button', { name: /live camera/i }));
      await waitFor(() => {
        expect(getUserMediaMock).toHaveBeenCalledTimes(2);
      });

      const stopsBeforeUnmount = stopMock.mock.calls.length;
      unmount();
      expect(stopMock.mock.calls.length).toBeGreaterThan(stopsBeforeUnmount);
    });
  });

  describe('DashboardPatientsView Delete Flow', () => {
    it('requires confirmation before calling DELETE /api/patients/[id] and removes patient from UI', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, deletedId: 'pat-1' }),
      });
      vi.stubGlobal('fetch', fetchMock);

      render(
        <DashboardPatientsView
          initialPatients={[
            {
              id: 'pat-1',
              full_name: 'Margaret Hughes',
              age: 68,
              blood_group: 'O+',
              breakfast_time: '08:30',
              conditions: ['Hypertension'],
              allergies: [],
            },
          ]}
          userDisplayName="Sarah Miller"
        />
      );

      expect(screen.getByRole('heading', { name: 'Margaret Hughes' })).toBeInTheDocument();

      // Click delete icon — should show confirmation, NOT call fetch yet
      fireEvent.click(screen.getByRole('button', { name: /delete margaret hughes/i }));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /confirm delete/i })).toBeInTheDocument();

      // Click Confirm Delete — calls DELETE API and removes patient
      fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/patients/pat-1', { method: 'DELETE' });
        expect(screen.queryByText('Margaret Hughes')).not.toBeInTheDocument();
      });

      vi.unstubAllGlobals();
    });
  });

  describe('DoctorVisitBriefPage Date Format & Header Buttons', () => {
    it('renders DD/MM/YYYY generated date and all 3 header action buttons on one row', () => {
      render(<DoctorVisitBriefPage />);

      const insightsBtn = screen.getByRole('button', { name: /condition-tailored insights/i });
      const copyBtn = screen.getByRole('button', { name: /copy summary/i });
      const printBtn = screen.getByRole('button', { name: /print \/ save pdf/i });

      expect(insightsBtn).toBeInTheDocument();
      expect(copyBtn).toBeInTheDocument();
      expect(printBtn).toBeInTheDocument();
      expect(insightsBtn.parentElement).toHaveClass('sm:flex-nowrap');

      expect(screen.getByText(/Date Generated: \d{2}\/\d{2}\/\d{4}/)).toBeInTheDocument();
    });
  });

  describe('SchedulePage Alerts Persistence & Anchor Recalculation Prompt', () => {
    it('persists Browser Alerts On across remounts until manually turned off and prompts to recalculate medications on anchor save', async () => {
      const createMemoryStorage = (): Storage => {
        const store = new Map<string, string>();
        return {
          get length() { return store.size; },
          clear: () => store.clear(),
          getItem: (k: string) => store.get(k) ?? null,
          key: (i: number) => Array.from(store.keys())[i] ?? null,
          removeItem: (k: string) => { store.delete(k); },
          setItem: (k: string, v: string) => { store.set(k, v); },
        };
      };
      vi.stubGlobal('localStorage', createMemoryStorage());
      vi.stubGlobal('sessionStorage', createMemoryStorage());

      // Mock Notification constructor API
      class MockNotification {
        static permission: NotificationPermission = 'granted';
        static requestPermission = vi.fn().mockResolvedValue('granted');
        constructor(public title: string, public options?: NotificationOptions) {}
      }
      vi.stubGlobal('Notification', MockNotification);

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, recalculatedCount: 1 }),
      });
      vi.stubGlobal('fetch', fetchMock);

      // Override mockSupabaseClient.from temporarily for SchedulePage queries
      const originalFrom = mockSupabaseClient.from;
      mockSupabaseClient.from = ((table: string) => {
        if (table === 'patients') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'pat-1',
                    full_name: 'Margaret Hughes',
                    breakfast_time: '08:30',
                    lunch_time: '13:30',
                    dinner_time: '20:30',
                    bedtime_time: '22:30',
                  },
                }),
                then: (cb: any) => cb({ data: [{ id: 'pat-1', full_name: 'Margaret Hughes' }] }),
              }),
            }),
          };
        }
        if (table === 'medications') {
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({
                  data: [
                    {
                      id: 'med-1',
                      drug_name: 'Metformin',
                      dosage: '500mg',
                      frequency_type: 'once_daily',
                      meal_timing: 'after_meal',
                      is_sos: false,
                      is_active: true,
                      scheduled_times: ['09:00'],
                    },
                  ],
                }),
              }),
            }),
          };
        }
        if (table === 'dose_logs') {
          return {
            select: () => ({
              eq: () => ({
                gte: async () => ({ data: [] }),
              }),
            }),
          };
        }
        return originalFrom();
      }) as any;

      try {
        const { unmount } = render(
          <AlertsProvider>
            <SchedulePage />
          </AlertsProvider>
        );

        const alertsBtn = await screen.findByRole('button', {
          name: /enable browser alerts and chimes/i,
        });
        expect(alertsBtn).toHaveTextContent('Browser Alerts Off');

        // Enable Browser Alerts
        fireEvent.click(alertsBtn);
        await waitFor(() => {
          expect(screen.getByText('Browser Alerts On')).toBeInTheDocument();
        });

        // Unmount and remount (simulating page reload) — should remain On
        unmount();
        render(
          <AlertsProvider>
            <SchedulePage />
          </AlertsProvider>
        );
        await waitFor(() => {
          expect(screen.getByText('Browser Alerts On')).toBeInTheDocument();
        });

        // Manual per-dose slot time editing
        fireEvent.click(screen.getByRole('button', { name: /edit time for metformin/i }));
        const timeInput = screen.getByLabelText(/new time for metformin/i);
        fireEvent.change(timeInput, { target: { value: '10:15' } });
        fireEvent.click(screen.getByRole('button', { name: /save time/i }));

        await waitFor(() => {
          expect(fetchMock).toHaveBeenCalledWith(
            '/api/medications/med-1',
            expect.objectContaining({
              method: 'PATCH',
              body: expect.stringContaining('"scheduled_times":["10:15"]'),
            })
          );
        });

        // Edit Routine Anchors and click Save — should show recalculation prompt
        fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
        fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

        expect(
          await screen.findByText(/update existing medication timings to match your new routine anchors/i)
        ).toBeInTheDocument();

        // Confirm recalculation
        fireEvent.click(
          screen.getByRole('button', { name: /yes, adjust medication timings/i })
        );

        await waitFor(() => {
          expect(fetchMock).toHaveBeenCalledWith(
            '/api/patients/pat-1',
            expect.objectContaining({
              method: 'PATCH',
              body: expect.stringContaining('"recalculate_medications":true'),
            })
          );
        });
      } finally {
        mockSupabaseClient.from = originalFrom;
        vi.unstubAllGlobals();
      }
    });
  });
});
