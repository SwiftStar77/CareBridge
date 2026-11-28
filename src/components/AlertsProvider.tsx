'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { BellRing, Check, Timer, X, Volume2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { matchDoseLogsToSlots, CompiledDoseSlot, getLocalDateStr } from '@/lib/domain/dose-matching';
import { formatAmPm } from '@/lib/domain/time';
import {
  playDueDoseChime,
  unlockAudioContext,
  isAudioContextRunning,
} from '@/lib/audio/chime';
import { createWorkerTicker } from '@/lib/audio/worker-timer';
import { loadAlertsPreference, saveAlertsPreference } from '@/lib/alerts/persistence';

const SNOOZE_DURATION_MS = 15 * 60 * 1000;
// 2-second Web Worker tick ensures immediate system-clock detection and rapid chime pulse
const WORKER_TICK_MS = 2000;
const NOTIFICATION_REPEAT_MS = 15000;

interface AlertsContextValue {
  alertsEnabled: boolean;
  notificationPermission: NotificationPermission;
  permissionRevokedNotice: boolean;
  audioUnlocked: boolean;
  dueDoses: CompiledDoseSlot[];
  toggleAlerts: () => Promise<void>;
  unlockAudio: () => Promise<void>;
  handleRegrantPermission: () => Promise<void>;
  logDoseAction: (dose: CompiledDoseSlot, action: 'TAKEN' | 'SNOOZED' | 'MISSED') => Promise<void>;
  refreshAlertsSchedule: () => Promise<void>;
}

const AlertsContext = createContext<AlertsContextValue | null>(null);

export function useAlerts(): AlertsContextValue {
  const ctx = useContext(AlertsContext);
  if (!ctx) {
    return {
      alertsEnabled: false,
      notificationPermission: 'default',
      permissionRevokedNotice: false,
      audioUnlocked: false,
      dueDoses: [],
      toggleAlerts: async () => {},
      unlockAudio: async () => {},
      handleRegrantPermission: async () => {},
      logDoseAction: async () => {},
      refreshAlertsSchedule: async () => {},
    };
  }
  return ctx;
}

export function AlertsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);

  const [userId, setUserId] = useState<string | null>(null);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');
  const [permissionRevokedNotice, setPermissionRevokedNotice] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  const [allSlots, setAllSlots] = useState<CompiledDoseSlot[]>([]);
  const [dueDoses, setDueDoses] = useState<CompiledDoseSlot[]>([]);

  const lastNotifiedAtRef = useRef<Map<string, number>>(new Map());
  const isPublicRoute = pathname === '/' || pathname === '/login' || pathname === '/reset-password';

  // Fetch all owned active medications + today's dose logs for global monitoring
  const refreshAlertsSchedule = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setUserId(null);
        setAllSlots([]);
        setDueDoses([]);
        setAlertsEnabled(false);
        return;
      }

      setUserId(user.id);
      const savedPref = loadAlertsPreference(user.id);
      setAlertsEnabled(savedPref);

      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotificationPermission(Notification.permission);
        if (savedPref && Notification.permission !== 'granted') {
          setPermissionRevokedNotice(true);
        } else {
          setPermissionRevokedNotice(false);
        }
      }

      const { data: patientsData } = await supabase
        .from('patients')
        .select('id, full_name')
        .eq('owner_id', user.id);

      const patientNameMap = new Map<string, string>();
      (patientsData || []).forEach((p: any) => patientNameMap.set(p.id, p.full_name));

      const { data: meds } = await supabase
        .from('medications')
        .select('id, patient_id, drug_name, dosage, meal_timing, frequency_type, scheduled_times, is_sos')
        .eq('owner_id', user.id)
        .eq('is_active', true);

      const todayStr = getLocalDateStr();
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const utcStart = new Date(`${todayStr}T00:00:00.000Z`);
      const queryStartIso = new Date(
        Math.min(startOfDay.getTime(), utcStart.getTime())
      ).toISOString();

      const logsRes = await supabase
        .from('dose_logs')
        .select('id, medication_id, scheduled_for, actioned_at, status, slot_index')
        .eq('owner_id', user.id)
        .gte('scheduled_for', queryStartIso);

      let logsData: any[] = logsRes.data || [];
      if (logsRes.error) {
        const fallbackLogsRes = await supabase
          .from('dose_logs')
          .select('id, medication_id, scheduled_for, actioned_at, status')
          .eq('owner_id', user.id)
          .gte('scheduled_for', queryStartIso);
        logsData = fallbackLogsRes.data || [];
      }

      const enrichedMeds = (meds || []).map((m: any) => ({
        ...m,
        patient_name: patientNameMap.get(m.patient_id) || 'Patient',
      }));

      const compiled = matchDoseLogsToSlots(enrichedMeds, logsData, todayStr);
      setAllSlots(compiled);
      lastNotifiedAtRef.current.clear();
    } catch {
      // Ignore transient load errors in global background watcher
    }
  }, [supabase]);

  useEffect(() => {
    if (!isPublicRoute) {
      refreshAlertsSchedule();
    } else {
      setDueDoses([]);
      setAllSlots([]);
    }
  }, [isPublicRoute, pathname, refreshAlertsSchedule]);

  // Listen for schedule updates from any page
  useEffect(() => {
    const handleUpdate = () => {
      refreshAlertsSchedule();
    };
    window.addEventListener('carebridge:schedule-updated', handleUpdate);
    return () => window.removeEventListener('carebridge:schedule-updated', handleUpdate);
  }, [refreshAlertsSchedule]);

  const unlockAudio = useCallback(async () => {
    const ok = await unlockAudioContext();
    setAudioUnlocked(ok);
  }, []);

  // Automatically unlock AudioContext on any user interaction while alerts are enabled
  useEffect(() => {
    if (!alertsEnabled || audioUnlocked) return;
    const handleGesture = async () => {
      const ok = await unlockAudioContext();
      if (ok) setAudioUnlocked(true);
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [alertsEnabled, audioUnlocked]);

  // Evaluate which doses are currently due (supports 15-min Snooze window)
  const evaluateDueDoses = useCallback(
    (shouldTriggerAlerts: boolean) => {
      const now = new Date();
      const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const nowMs = now.getTime();

      const due = allSlots.filter((slot) => {
        if (slot.scheduled_time > currentHHMM) return false;
        if (slot.status === 'PENDING') return true;
        if (slot.status === 'SNOOZED' && slot.actioned_at) {
          const snoozedElapsed = nowMs - new Date(slot.actioned_at).getTime();
          return snoozedElapsed >= SNOOZE_DURATION_MS;
        }
        return false;
      });

      setDueDoses(due);

      if (!shouldTriggerAlerts || !alertsEnabled || due.length === 0) {
        return;
      }

      // Play continuous Web Audio chime pulse
      if (isAudioContextRunning()) {
        setAudioUnlocked(true);
        playDueDoseChime();
      } else {
        unlockAudioContext().then((ok) => {
          setAudioUnlocked(ok);
          if (ok) playDueDoseChime();
        });
      }

      // Trigger recurring browser notifications (with tag + renotify)
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        due.forEach((d) => {
          const lastAt = lastNotifiedAtRef.current.get(d.id) ?? 0;
          if (nowMs - lastAt >= NOTIFICATION_REPEAT_MS) {
            lastNotifiedAtRef.current.set(d.id, nowMs);
            new Notification(`CareBridge: Dose Due — ${d.drug_name}`, {
              body: `${d.patient_name ? d.patient_name + ': ' : ''}Time to take ${d.drug_name} (${d.dosage || 'Prescribed dose'}) — scheduled ${formatAmPm(d.scheduled_time)}.`,
              tag: `carebridge-dose-${d.id}`,
              renotify: true,
            } as NotificationOptions);
          }
        });
      }
    },
    [allSlots, alertsEnabled]
  );

  // Drive 4-second check & continuous chime loop via Web Worker (background-tab resilient)
  useEffect(() => {
    if (isPublicRoute) return;

    evaluateDueDoses(true);

    if (!alertsEnabled) {
      return;
    }

    const stopWorker = createWorkerTicker(WORKER_TICK_MS, () => {
      evaluateDueDoses(true);
    });

    return () => {
      stopWorker();
    };
  }, [isPublicRoute, alertsEnabled, evaluateDueDoses]);

  const toggleAlerts = useCallback(async () => {
    if (!alertsEnabled) {
      let perm: NotificationPermission = notificationPermission;
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'granted') {
        perm = await Notification.requestPermission();
        setNotificationPermission(perm);
      }
      const ok = await unlockAudioContext();
      setAudioUnlocked(ok);
      setAlertsEnabled(true);
      if (userId) saveAlertsPreference(true, userId);
      setPermissionRevokedNotice(
        typeof window !== 'undefined' && 'Notification' in window && perm !== 'granted'
      );
    } else {
      setAlertsEnabled(false);
      if (userId) saveAlertsPreference(false, userId);
      setPermissionRevokedNotice(false);
      lastNotifiedAtRef.current.clear();
    }
  }, [alertsEnabled, notificationPermission, userId]);

  const handleRegrantPermission = useCallback(async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        setPermissionRevokedNotice(false);
      }
    }
  }, []);

  const logDoseAction = useCallback(
    async (dose: CompiledDoseSlot, action: 'TAKEN' | 'SNOOZED' | 'MISSED') => {
      if (!userId) return;
      const nowIso = new Date().toISOString();

      // Optimistically update slots and dueDoses immediately so banner & chime dismiss right away
      setAllSlots((prev) =>
        prev.map((slot) =>
          slot.id === dose.id
            ? { ...slot, status: action, actioned_at: nowIso }
            : slot
        )
      );
      setDueDoses((prev) => prev.filter((d) => d.id !== dose.id));
      lastNotifiedAtRef.current.delete(dose.id);

      try {
        if (dose.log_id) {
          let updateRes = await supabase
            .from('dose_logs')
            .update({
              status: action,
              actioned_at: nowIso,
              slot_index: dose.slot_index,
            })
            .eq('id', dose.log_id)
            .eq('owner_id', userId);

          if (updateRes.error) {
            await supabase
              .from('dose_logs')
              .update({
                status: action,
                actioned_at: nowIso,
              })
              .eq('id', dose.log_id)
              .eq('owner_id', userId);
          }
        } else {
          let insertRes = await supabase.from('dose_logs').insert({
            medication_id: dose.medication_id,
            patient_id: dose.patient_id,
            owner_id: userId,
            scheduled_for: dose.scheduled_datetime,
            actioned_at: nowIso,
            status: action,
            slot_index: dose.slot_index,
            source: 'WEB_APP',
          });

          if (insertRes.error) {
            await supabase.from('dose_logs').insert({
              medication_id: dose.medication_id,
              patient_id: dose.patient_id,
              owner_id: userId,
              scheduled_for: dose.scheduled_datetime,
              actioned_at: nowIso,
              status: action,
              source: 'WEB_APP',
            });
          }
        }
        await refreshAlertsSchedule();
        window.dispatchEvent(new CustomEvent('carebridge:schedule-updated'));
      } catch {
        // Ignore transient log errors
      }
    },
    [refreshAlertsSchedule, supabase, userId]
  );

  const contextValue = useMemo(
    () => ({
      alertsEnabled,
      notificationPermission,
      permissionRevokedNotice,
      audioUnlocked,
      dueDoses,
      toggleAlerts,
      unlockAudio,
      handleRegrantPermission,
      logDoseAction,
      refreshAlertsSchedule,
    }),
    [
      alertsEnabled,
      notificationPermission,
      permissionRevokedNotice,
      audioUnlocked,
      dueDoses,
      toggleAlerts,
      unlockAudio,
      handleRegrantPermission,
      logDoseAction,
      refreshAlertsSchedule,
    ]
  );

  return (
    <AlertsContext.Provider value={contextValue}>
      {!isPublicRoute && dueDoses.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-50 bg-amber/25 border-b-2 border-amber px-3 sm:px-4 py-3 text-espresso shadow-sm animate-alert-in"
        >
          <div className="max-w-7xl mx-auto flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <BellRing className="w-5 h-5 text-amber-dark shrink-0 animate-bounce" aria-hidden="true" />
                <span className="text-xs sm:text-sm font-extrabold text-espresso">
                  Due Dose Alert ({dueDoses.length} {dueDoses.length === 1 ? 'dose' : 'doses'} due now)
                </span>
              </div>

              {alertsEnabled && !audioUnlocked && (
                <button
                  type="button"
                  onClick={unlockAudio}
                  className="inline-flex items-center px-3 py-1.5 sm:py-1 rounded bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark transition-colors min-h-[36px] sm:min-h-0"
                >
                  <Volume2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  <span>Click to Enable Alarm Sound</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
              {dueDoses.map((due) => (
                <div
                  key={due.id}
                  className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 px-3 py-2 sm:py-1.5 rounded-md bg-cream border border-amber text-xs shadow-2xs"
                >
                  <span className="font-bold text-espresso">
                    {due.patient_name ? `${due.patient_name} — ` : ''}
                    {due.drug_name} ({due.dosage || 'Prescribed dose'}) at {formatAmPm(due.scheduled_time)}
                  </span>
                  <div className="flex items-center gap-1.5 sm:gap-1">
                    <button
                      type="button"
                      onClick={() => logDoseAction(due, 'TAKEN')}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center px-3 sm:px-2 py-1.5 sm:py-0.5 rounded bg-emerald-600 text-cream font-semibold hover:bg-emerald-700 transition-colors min-h-[36px] sm:min-h-0"
                    >
                      <Check className="w-3 h-3 mr-1" aria-hidden="true" />
                      <span>Taken</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => logDoseAction(due, 'SNOOZED')}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center px-3 sm:px-2 py-1.5 sm:py-0.5 rounded bg-sand border border-espresso/20 text-espresso font-semibold hover:bg-espresso/5 transition-colors min-h-[36px] sm:min-h-0"
                    >
                      <Timer className="w-3 h-3 mr-1 text-amber-dark" aria-hidden="true" />
                      <span>Snooze 15m</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => logDoseAction(due, 'MISSED')}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center px-3 sm:px-2 py-1.5 sm:py-0.5 rounded bg-cream border border-rose-300 text-rose-700 font-semibold hover:bg-rose-50 transition-colors min-h-[36px] sm:min-h-0"
                    >
                      <X className="w-3 h-3 mr-1" aria-hidden="true" />
                      <span>Missed</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {children}
    </AlertsContext.Provider>
  );
}
