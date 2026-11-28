import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { AlertsProvider, useAlerts } from './AlertsProvider';

const mockUsePathname = vi.fn(() => '/dashboard');

vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

const mockWorkerTerminate = vi.fn();
const mockWorkerPostMessage = vi.fn();
let capturedWorkerOnMessage: ((ev: MessageEvent) => void) | null = null;

vi.mock('@/lib/audio/chime', () => ({
  playDueDoseChime: vi.fn(),
  unlockAudioContext: vi.fn().mockResolvedValue(true),
  isAudioContextRunning: vi.fn(() => true),
}));

import { playDueDoseChime } from '@/lib/audio/chime';

const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
const mockInsert = vi.fn().mockResolvedValue({ error: null });
let mockDoseLogsData: any[] = [];

const mockSupabaseClient = {
  auth: {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: 'user-1', email: 'caregiver@test.com' } },
    }),
  },
  from: (table: string) => {
    if (table === 'patients') {
      return {
        select: () => ({
          eq: async () => ({
            data: [{ id: 'pat-1', full_name: 'Margaret Hughes' }],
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
                  patient_id: 'pat-1',
                  drug_name: 'Metformin',
                  dosage: '500mg',
                  meal_timing: 'after_meal',
                  frequency_type: 'once_daily',
                  scheduled_times: ['00:00'], // Always due
                  is_sos: false,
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
            gte: async () => ({ data: mockDoseLogsData }),
          }),
        }),
        insert: mockInsert,
        update: () => ({ eq: mockUpdateEq }),
      };
    }
    return {};
  },
};

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockSupabaseClient,
}));

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => { store.delete(k); },
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
}

function AlertsControlProbe() {
  const { alertsEnabled, toggleAlerts } = useAlerts();
  return (
    <button onClick={toggleAlerts}>
      {alertsEnabled ? 'Alerts Active' : 'Alerts Paused'}
    </button>
  );
}

describe('Global AlertsProvider & Web Worker Lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDoseLogsData = [];
    mockUsePathname.mockReturnValue('/dashboard');
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());

    class MockNotification {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn().mockResolvedValue('granted');
      constructor(public title: string, public options?: NotificationOptions) {}
    }
    vi.stubGlobal('Notification', MockNotification);

    class MockWorker {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor() {
        setTimeout(() => {
          capturedWorkerOnMessage = this.onmessage;
        }, 0);
      }
      postMessage = mockWorkerPostMessage;
      terminate = mockWorkerTerminate;
    }
    vi.stubGlobal('Worker', MockWorker);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:mock-worker'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('triggers due-dose alert + chime on /dashboard, stops upon marking Taken, and terminates Web Worker on unmount', async () => {
    const { unmount } = render(
      <AlertsProvider>
        <AlertsControlProbe />
      </AlertsProvider>
    );

    // Enable alerts via toggle
    const toggleBtn = await screen.findByRole('button', { name: /alerts paused/i });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /alerts active/i })).toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/Margaret Hughes — Metformin/i)).toBeInTheDocument();
      expect(playDueDoseChime).toHaveBeenCalled();
    });

    // Simulate worker tick firing another chime pulse
    if (capturedWorkerOnMessage) {
      capturedWorkerOnMessage({ data: 'TICK' } as MessageEvent);
      expect(vi.mocked(playDueDoseChime).mock.calls.length).toBeGreaterThanOrEqual(2);
    }

    // User clicks Taken on global banner — logs dose and clears alert banner
    mockDoseLogsData = [
      {
        id: 'log-1',
        medication_id: 'med-1',
        scheduled_for: '2026-11-28T00:00:00.000Z',
        status: 'TAKEN',
        slot_index: 0,
      },
    ];
    fireEvent.click(screen.getByRole('button', { name: /taken/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    // Unmounting terminates the Web Worker cleanly
    unmount();
    expect(mockWorkerTerminate).toHaveBeenCalled();
  });
});
