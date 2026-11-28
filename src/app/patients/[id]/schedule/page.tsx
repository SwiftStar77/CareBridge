'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Bell,
  BellOff,
  BellRing,
  Download,
  AlertCircle,
  Pill,
  Check,
  X,
  Timer,
  ShieldAlert,
  UserPlus,
  Pencil,
  Trash2,
  Save,
  ClockIcon,
  Loader2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { generateIcsCalendar } from '@/lib/domain/ics';
import { formatAmPm } from '@/lib/domain/time';
import { getMealLabel } from '@/lib/domain/meal-label';
import { MEAL_TIMING_OPTIONS } from '@/lib/domain/schedule';
import { matchDoseLogsToSlots, getLocalDateStr } from '@/lib/domain/dose-matching';
import { useAlerts } from '@/components/AlertsProvider';

export default function SchedulePage() {
  const params = useParams();
  const router = useRouter();
  const patientId = params.id as string;
  const supabase = createClient();

  const [patient, setPatient] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [medications, setMedications] = useState<any[]>([]);
  const [doseLogs, setDoseLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Global Background-Resilient Alerts Context
  const {
    alertsEnabled,
    notificationPermission,
    permissionRevokedNotice,
    toggleAlerts,
    handleRegrantPermission,
    refreshAlertsSchedule,
  } = useAlerts();

  // Inline Per-Dose Slot Time Edit State
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editedSlotTime, setEditedSlotTime] = useState<string>('08:30');
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);

  // Medication Edit/Delete State
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    drug_name: string;
    dosage: string;
    frequency_type: string;
    meal_timing: string;
  }>({ drug_name: '', dosage: '', frequency_type: 'once_daily', meal_timing: 'after_meal' });
  const [savingMedId, setSavingMedId] = useState<string | null>(null);
  const [deletingMedId, setDeletingMedId] = useState<string | null>(null);
  const [confirmDeleteMedId, setConfirmDeleteMedId] = useState<string | null>(null);
  const [medActionError, setMedActionError] = useState<string | null>(null);

  // Routine Anchor Edit State
  const [editingAnchors, setEditingAnchors] = useState(false);
  const [anchorDraft, setAnchorDraft] = useState({
    breakfast_time: '08:30',
    lunch_time: '13:30',
    dinner_time: '20:30',
    bedtime_time: '22:30',
  });
  const [savingAnchors, setSavingAnchors] = useState(false);
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [showAnchorRecalcPrompt, setShowAnchorRecalcPrompt] = useState(false);

  // Load Patient, Medications, and Dose Logs
  const loadData = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }

      const { data: allPatients } = await supabase
        .from('patients')
        .select('id, full_name')
        .eq('owner_id', user.id);
      setPatients(allPatients || []);

      const { data: currentP } = await supabase
        .from('patients')
        .select('*')
        .eq('id', patientId)
        .single();
      setPatient(currentP);

      if (currentP) {
        setAnchorDraft({
          breakfast_time: currentP.breakfast_time ?? '08:30',
          lunch_time: currentP.lunch_time ?? '13:30',
          dinner_time: currentP.dinner_time ?? '20:30',
          bedtime_time: currentP.bedtime_time ?? '22:30',
        });
      }

      const { data: meds } = await supabase
        .from('medications')
        .select('*')
        .eq('patient_id', patientId)
        .eq('is_active', true);
      setMedications(meds || []);

      // Fetch today's dose logs (cover both local midnight and UTC midnight)
      const todayStr = getLocalDateStr();
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const utcStart = new Date(`${todayStr}T00:00:00.000Z`);
      const queryStartIso = new Date(
        Math.min(startOfDay.getTime(), utcStart.getTime())
      ).toISOString();

      const { data: logs } = await supabase
        .from('dose_logs')
        .select('*')
        .eq('patient_id', patientId)
        .eq('owner_id', user.id)
        .gte('scheduled_for', queryStartIso);
      setDoseLogs(logs || []);
    } catch (err) {
      console.error('Error loading schedule:', err);
    } finally {
      setLoading(false);
    }
  }, [patientId, router, supabase]);

  useEffect(() => {
    if (patientId) {
      loadData();
    }
  }, [patientId, loadData]);

  // Refresh schedule board whenever global alerts banner logs a dose
  useEffect(() => {
    const onScheduleUpdated = () => {
      loadData();
    };
    window.addEventListener('carebridge:schedule-updated', onScheduleUpdated);
    return () => window.removeEventListener('carebridge:schedule-updated', onScheduleUpdated);
  }, [loadData]);

  // Compile Today's Scheduled Dose Items deterministically by slot_index
  const todayDoses = useMemo(() => {
    return matchDoseLogsToSlots(medications, doseLogs, getLocalDateStr());
  }, [medications, doseLogs]);

  // As-Needed (SOS) Medications
  const sosMedications = useMemo(() => {
    return medications.filter((m) => m.is_sos);
  }, [medications]);

  // Log Dose Action (TAKEN, SNOOZED, MISSED) — updates DB and global alert scheduler
  const logDose = async (
    medicationId: string,
    scheduledIso: string,
    action: 'TAKEN' | 'SNOOZED' | 'MISSED',
    existingLogId?: string,
    slotIndex?: number
  ) => {
    const nowIso = new Date().toISOString();
    // Optimistically update local doseLogs so UI responds immediately
    setDoseLogs((prev) => {
      if (existingLogId) {
        return prev.map((l) =>
          l.id === existingLogId
            ? { ...l, status: action, actioned_at: nowIso }
            : l
        );
      }
      return [
        ...prev,
        {
          id: `temp-${medicationId}-${slotIndex ?? 0}`,
          medication_id: medicationId,
          scheduled_for: scheduledIso,
          actioned_at: nowIso,
          status: action,
          slot_index: slotIndex,
        },
      ];
    });

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      if (existingLogId && !existingLogId.startsWith('temp-')) {
        const updateRes = await supabase
          .from('dose_logs')
          .update({
            status: action,
            actioned_at: nowIso,
            ...(typeof slotIndex === 'number' ? { slot_index: slotIndex } : {}),
          })
          .eq('id', existingLogId)
          .eq('owner_id', user.id);

        if (updateRes.error) {
          await supabase
            .from('dose_logs')
            .update({
              status: action,
              actioned_at: nowIso,
            })
            .eq('id', existingLogId)
            .eq('owner_id', user.id);
        }
      } else {
        const insertRes = await supabase.from('dose_logs').insert({
          medication_id: medicationId,
          patient_id: patientId,
          owner_id: user.id,
          scheduled_for: scheduledIso,
          actioned_at: nowIso,
          status: action,
          ...(typeof slotIndex === 'number' ? { slot_index: slotIndex } : {}),
          source: 'WEB_APP',
        });

        if (insertRes.error) {
          await supabase.from('dose_logs').insert({
            medication_id: medicationId,
            patient_id: patientId,
            owner_id: user.id,
            scheduled_for: scheduledIso,
            actioned_at: nowIso,
            status: action,
            source: 'WEB_APP',
          });
        }
      }

      await loadData();
      await refreshAlertsSchedule();
    } catch (err) {
      console.error('Error logging dose:', err);
    }
  };

  // Manual per-dose slot time adjustment
  const handleSaveSlotTime = async (dose: (typeof todayDoses)[number]) => {
    const med = medications.find((m) => m.id === dose.medication_id);
    if (!med || !editedSlotTime) return;
    setSavingSlotId(dose.id);
    setMedActionError(null);
    try {
      const currentTimes = [...(med.scheduled_times || [])].sort();
      currentTimes[dose.slot_index] = editedSlotTime;
      const res = await fetch(`/api/medications/${med.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drug_name: med.drug_name,
          dosage: med.dosage || null,
          frequency_type: med.frequency_type,
          meal_timing: med.meal_timing,
          scheduled_times: currentTimes,
          verification_status: med.verification_status || 'VERIFIED',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update dose time.');
      setEditingSlotId(null);
      await loadData();
      await refreshAlertsSchedule();
    } catch (err: unknown) {
      setMedActionError(err instanceof Error ? err.message : 'Unable to update dose time.');
    } finally {
      setSavingSlotId(null);
    }
  };

  // Medication Edit helpers
  const startEditingMed = (med: any) => {
    setMedActionError(null);
    setConfirmDeleteMedId(null);
    setEditingMedId(med.id);
    setEditDraft({
      drug_name: med.drug_name || '',
      dosage: med.dosage || '',
      frequency_type: med.frequency_type || 'once_daily',
      meal_timing: med.meal_timing || 'after_meal',
    });
  };

  const handleSaveMed = async (medId: string) => {
    setMedActionError(null);
    setSavingMedId(medId);
    try {
      const res = await fetch(`/api/medications/${medId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drug_name: editDraft.drug_name.trim(),
          dosage: editDraft.dosage.trim() || null,
          frequency_type: editDraft.frequency_type,
          meal_timing: editDraft.meal_timing,
          verification_status: 'VERIFIED',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update medication.');
      setEditingMedId(null);
      await loadData();
      await refreshAlertsSchedule();
    } catch (err: unknown) {
      setMedActionError(err instanceof Error ? err.message : 'Unable to update medication.');
    } finally {
      setSavingMedId(null);
    }
  };

  const handleDeleteMed = async (medId: string) => {
    setMedActionError(null);
    setDeletingMedId(medId);
    try {
      const res = await fetch(`/api/medications/${medId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete medication.');
      setConfirmDeleteMedId(null);
      setEditingMedId(null);
      await loadData();
      await refreshAlertsSchedule();
      await refreshAlertsSchedule();
    } catch (err: unknown) {
      setMedActionError(err instanceof Error ? err.message : 'Unable to delete medication.');
    } finally {
      setDeletingMedId(null);
    }
  };

  // Routine Anchor save (prompts to recalculate active medications if any exist)
  const commitSaveAnchors = async (recalculateMedications: boolean) => {
    setAnchorError(null);
    setSavingAnchors(true);
    try {
      const res = await fetch(`/api/patients/${patientId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...anchorDraft,
          recalculate_medications: recalculateMedications,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update routine anchors.');
      setShowAnchorRecalcPrompt(false);
      setEditingAnchors(false);
      await loadData();
      await refreshAlertsSchedule();
    } catch (err: unknown) {
      setAnchorError(err instanceof Error ? err.message : 'Unable to update anchors.');
    } finally {
      setSavingAnchors(false);
    }
  };

  const handleSaveAnchorsClick = () => {
    const hasScheduledMeds = medications.some((m) => !m.is_sos);
    if (hasScheduledMeds) {
      setShowAnchorRecalcPrompt(true);
    } else {
      commitSaveAnchors(false);
    }
  };

  // Download RFC-5545 .ics Calendar
  const handleDownloadCalendar = () => {
    if (!medications || medications.length === 0) {
      alert('No active medications available to export.');
      return;
    }
    const icsContent = generateIcsCalendar(
      medications.map((m) => ({
        id: m.id,
        drug_name: m.drug_name,
        dosage: m.dosage,
        scheduled_times: m.scheduled_times || [],
        meal_timing: m.meal_timing,
        patient_name: patient?.full_name || 'Patient',
        is_sos: m.is_sos,
      })),
      `${patient?.full_name || 'Patient'} - CareBridge Schedule`
    );
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${patient?.full_name || 'CareBridge'}_Schedule.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-cream flex flex-col">
        <Navbar currentPatientId={patientId} patients={patients} />
        <main className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-terracotta" aria-hidden="true" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <Navbar currentPatientId={patientId} patients={patients} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 animate-page-in">
        {/* Top Header & Alert Controls */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between pb-6 border-b border-espresso/15 gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-espresso">
              Today&apos;s Medication Schedule
            </h1>
            <p className="mt-1 text-sm text-espresso-muted">
              Live adherence board for <span className="font-semibold text-espresso">{patient?.full_name}</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Single Browser Alerts Toggle */}
            <button
              onClick={toggleAlerts}
              className={`inline-flex items-center px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                alertsEnabled
                  ? 'bg-amber text-espresso border-amber-dark shadow-2xs'
                  : 'bg-cream border-espresso/20 text-espresso hover:bg-espresso/5'
              }`}
              aria-label={alertsEnabled ? 'Disable browser alerts and chimes' : 'Enable browser alerts and chimes'}
            >
              {alertsEnabled ? (
                <Bell className="w-3.5 h-3.5 mr-1.5 text-espresso" aria-hidden="true" />
              ) : (
                <BellOff className="w-3.5 h-3.5 mr-1.5 text-espresso/50" aria-hidden="true" />
              )}
              <span>Browser Alerts {alertsEnabled ? 'On' : 'Off'}</span>
            </button>

            {/* One-Click .ics Calendar Export */}
            <button
              onClick={handleDownloadCalendar}
              className="inline-flex items-center px-3.5 py-1.5 rounded-md text-xs font-semibold bg-terracotta text-cream hover:bg-terracotta-dark shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              <span>Export .ics Calendar</span>
            </button>

            <Link
              href="/patients/new"
              className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-semibold bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              <span>Add New Patient</span>
            </Link>
          </div>
        </div>

        {/* Alerts note */}
        {alertsEnabled && (
          <p className="mt-3 text-[11px] text-espresso-muted">
            Recurring chimes and browser notifications are active while this tab is open. Use .ics export for device-level reminders.
          </p>
        )}

        {/* Revoked Browser Notification Permission Prompt */}
        {alertsEnabled && permissionRevokedNotice && (
          <div className="mt-3 p-3 rounded-lg bg-amber/15 border border-amber flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-espresso">
              <AlertCircle className="w-4 h-4 text-amber-dark shrink-0" aria-hidden="true" />
              <span>
                {notificationPermission === 'denied'
                  ? 'Browser notifications are currently blocked in your browser settings. In-app chimes remain active; re-enable notifications in your browser site settings.'
                  : 'Browser notification permission is not granted yet. Re-grant permission to receive desktop alerts.'}
              </span>
            </div>
            {notificationPermission !== 'denied' && (
              <button
                type="button"
                onClick={handleRegrantPermission}
                className="px-3 py-1 rounded bg-terracotta text-cream font-semibold hover:bg-terracotta-dark shrink-0"
              >
                Re-grant Permission
              </button>
            )}
          </div>
        )}

        {/* Schedule Board Grid */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Column: Today's Doses */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-lg font-bold text-espresso flex items-center">
              <Clock className="w-5 h-5 text-terracotta mr-2" aria-hidden="true" />
              <span>Scheduled Doses for Today</span>
            </h2>

            {todayDoses.length === 0 ? (
              <div className="p-8 bg-sand rounded-lg border border-espresso/15 text-center text-espresso-muted">
                <Pill className="w-8 h-8 mx-auto text-espresso/40 mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-espresso">No recurring doses scheduled for today.</p>
                <p className="text-xs mt-1">Use the Capture Intake tab to add new prescriptions.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {todayDoses.map((dose) => {
                  const isTaken = dose.status === 'TAKEN';
                  const isSnoozed = dose.status === 'SNOOZED';
                  const isMissed = dose.status === 'MISSED';

                  return (
                    <div
                      key={dose.id}
                      className={`p-4 rounded-lg border shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors ${
                        isTaken
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : isMissed
                          ? 'bg-rose-50/70 border-rose-200'
                          : isSnoozed
                          ? 'bg-amber/15 border-amber/40'
                          : 'bg-sand border-espresso/15'
                      }`}
                    >
                      <div className="flex items-start space-x-3">
                        <div className="px-2.5 py-1.5 rounded-md bg-cream border border-espresso/15 text-center shrink-0">
                          {editingSlotId === dose.id ? (
                            <div className="flex flex-col items-center gap-1">
                              <input
                                type="time"
                                value={editedSlotTime}
                                onChange={(e) => setEditedSlotTime(e.target.value)}
                                aria-label={`New time for ${dose.drug_name}`}
                                className="font-mono text-xs font-bold text-espresso bg-sand border border-espresso/20 rounded px-1 py-0.5 focus:outline-none focus:ring-1 focus:ring-terracotta"
                              />
                              <span className="text-[10px] text-espresso-muted">
                                {formatAmPm(editedSlotTime)}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={savingSlotId === dose.id}
                                  onClick={() => handleSaveSlotTime(dose)}
                                  className="px-2 py-0.5 rounded bg-terracotta text-cream text-[10px] font-semibold hover:bg-terracotta-dark disabled:opacity-60"
                                >
                                  {savingSlotId === dose.id ? '...' : 'Save Time'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSlotId(null)}
                                  className="px-1.5 py-0.5 rounded bg-cream border border-espresso/20 text-[10px] font-semibold text-espresso hover:bg-espresso/5"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-center gap-1">
                                <span className="font-mono text-sm font-bold text-espresso">
                                  {formatAmPm(dose.scheduled_time)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSlotId(dose.id);
                                    setEditedSlotTime(dose.scheduled_time);
                                  }}
                                  aria-label={`Edit time for ${dose.drug_name}`}
                                  className="p-0.5 rounded hover:bg-espresso/10 text-espresso-muted hover:text-espresso transition-colors"
                                >
                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </div>
                              <span className="text-[10px] uppercase font-semibold text-espresso-muted block">
                                {getMealLabel(dose.meal_timing, dose.frequency_type, dose.slot_index)}
                              </span>
                            </>
                          )}
                        </div>

                        <div>
                          <h3 className="text-base font-bold text-espresso">{dose.drug_name}</h3>
                          <p className="text-xs text-espresso-muted font-medium">
                            {dose.dosage || 'Prescribed dose'}
                          </p>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center space-x-2 shrink-0">
                        <button
                          onClick={() => logDose(dose.medication_id, dose.scheduled_datetime, 'TAKEN', dose.log_id, dose.slot_index)}
                          className={`inline-flex items-center px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            isTaken
                              ? 'bg-emerald-600 text-cream shadow-2xs'
                              : 'bg-cream border border-emerald-600/40 text-emerald-800 hover:bg-emerald-50'
                          }`}
                          aria-label={`Mark ${dose.drug_name} as taken`}
                        >
                          <Check className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                          <span>{isTaken ? 'Taken' : 'Take'}</span>
                        </button>

                        <button
                          onClick={() => logDose(dose.medication_id, dose.scheduled_datetime, 'SNOOZED', dose.log_id, dose.slot_index)}
                          className={`inline-flex items-center px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            isSnoozed
                              ? 'bg-amber text-espresso'
                              : 'bg-cream border border-espresso/20 text-espresso hover:bg-espresso/5'
                          }`}
                          aria-label={`Snooze ${dose.drug_name} reminder by 15 minutes`}
                        >
                          <Timer className="w-3.5 h-3.5 mr-1 text-amber-dark" aria-hidden="true" />
                          <span>Snooze</span>
                        </button>

                        <button
                          onClick={() => logDose(dose.medication_id, dose.scheduled_datetime, 'MISSED', dose.log_id, dose.slot_index)}
                          className={`inline-flex items-center px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                            isMissed
                              ? 'bg-rose-600 text-cream'
                              : 'bg-cream border border-rose-300 text-rose-700 hover:bg-rose-50'
                          }`}
                          aria-label={`Mark ${dose.drug_name} as missed`}
                        >
                          <X className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                          <span>Missed</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: SOS, Medications Management, Anchors */}
          <div className="space-y-6">
            {/* As-Needed (SOS) Section */}
            <div className="p-5 bg-sand rounded-lg border border-espresso/15 shadow-xs">
              <h2 className="text-base font-bold text-espresso flex items-center mb-3">
                <ShieldAlert className="w-4 h-4 text-amber-dark mr-1.5" aria-hidden="true" />
                <span>As-Needed (SOS) Medications</span>
              </h2>

              {sosMedications.length === 0 ? (
                <p className="text-xs text-espresso-muted italic">
                  No SOS medications registered for this patient.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {sosMedications.map((sos) => (
                    <div
                      key={sos.id}
                      className="p-3 bg-cream rounded-md border border-espresso/10 flex items-center justify-between"
                    >
                      <div>
                        <h4 className="text-sm font-bold text-espresso">{sos.drug_name}</h4>
                        <p className="text-xs text-espresso-muted">
                          {sos.dosage || 'As directed'} • {sos.verification_reason || 'Take only as needed'}
                        </p>
                      </div>

                      <button
                        onClick={() => logDose(sos.id, new Date().toISOString(), 'TAKEN')}
                        className="px-2.5 py-1 rounded bg-cream border border-espresso/20 text-xs font-semibold text-espresso hover:bg-espresso/5 shadow-2xs"
                      >
                        Log Dose
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Medications Management (Edit / Delete) */}
            <div className="p-5 bg-sand rounded-lg border border-espresso/15 shadow-xs">
              <h2 className="text-sm font-bold text-espresso uppercase tracking-wider mb-3 flex items-center justify-between">
                <span className="flex items-center">
                  <Pill className="w-4 h-4 text-terracotta mr-1.5" aria-hidden="true" />
                  Active Medications
                </span>
                <Link
                  href={`/patients/${patientId}/intake`}
                  className="text-[11px] font-semibold text-terracotta hover:underline"
                >
                  + Add via Capture
                </Link>
              </h2>

              {medActionError && (
                <div className="mb-3 p-2 rounded bg-terracotta/10 border border-terracotta/30 text-[11px] text-terracotta-dark font-medium">
                  {medActionError}
                </div>
              )}

              {medications.length === 0 ? (
                <p className="text-xs text-espresso-muted italic">No active medications. Use Capture Intake to add prescriptions.</p>
              ) : (
                <ul className="divide-y divide-espresso/10 space-y-0">
                  {medications.map((med) => {
                    const isEditing = editingMedId === med.id;
                    const isSaving = savingMedId === med.id;
                    const isDeleting = deletingMedId === med.id;
                    const confirmDelete = confirmDeleteMedId === med.id;

                    return (
                      <li key={med.id} className="py-3">
                        {!isEditing ? (
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-espresso block">{med.drug_name}</span>
                              <span className="text-[11px] text-espresso-muted">
                                {med.dosage || 'Dose unspecified'} •{' '}
                                {med.frequency_type?.replace(/_/g, ' ')} •{' '}
                                {med.is_sos ? 'SOS' : (med.scheduled_times || []).map(formatAmPm).join(', ')}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {!confirmDelete ? (
                                <>
                                  <button
                                    onClick={() => startEditingMed(med)}
                                    className="p-1.5 rounded bg-cream border border-espresso/15 hover:bg-espresso/5 text-espresso transition-colors"
                                    aria-label={`Edit ${med.drug_name}`}
                                  >
                                    <Pencil className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    onClick={() => { setConfirmDeleteMedId(med.id); setMedActionError(null); }}
                                    className="p-1.5 rounded bg-cream border border-rose-200 hover:bg-rose-50 text-rose-600 transition-colors"
                                    aria-label={`Delete ${med.drug_name}`}
                                  >
                                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] text-rose-600 font-semibold">Delete?</span>
                                  <button
                                    onClick={() => handleDeleteMed(med.id)}
                                    disabled={isDeleting}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-cream text-[11px] font-semibold hover:bg-rose-700 disabled:opacity-60"
                                  >
                                    {isDeleting ? '...' : 'Yes'}
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteMedId(null)}
                                    className="px-2 py-0.5 rounded bg-cream border border-espresso/20 text-[11px] font-semibold text-espresso hover:bg-espresso/5"
                                  >
                                    No
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          /* Inline Edit Form */
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <div className="col-span-2">
                                <label className="block text-[11px] font-semibold text-espresso mb-0.5">Drug Name</label>
                                <input
                                  type="text"
                                  value={editDraft.drug_name}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, drug_name: e.target.value }))}
                                  className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-espresso mb-0.5">Dosage</label>
                                <input
                                  type="text"
                                  placeholder="e.g. 500mg"
                                  value={editDraft.dosage}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, dosage: e.target.value }))}
                                  className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-espresso mb-0.5">Frequency</label>
                                <select
                                  value={editDraft.frequency_type}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, frequency_type: e.target.value }))}
                                  className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                                >
                                  <option value="once_daily">Once Daily</option>
                                  <option value="twice_daily">Twice Daily</option>
                                  <option value="thrice_daily">Thrice Daily</option>
                                  <option value="four_times_daily">4x Daily</option>
                                  <option value="as_needed_sos">SOS</option>
                                </select>
                              </div>
                              <div className="col-span-2">
                                <label className="block text-[11px] font-semibold text-espresso mb-0.5">Meal Timing</label>
                                <select
                                  value={editDraft.meal_timing}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, meal_timing: e.target.value }))}
                                  className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                                >
                                  {MEAL_TIMING_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                  {!MEAL_TIMING_OPTIONS.some((o) => o.value === editDraft.meal_timing) && (
                                    <option value={editDraft.meal_timing}>
                                      {editDraft.meal_timing.replace(/_/g, ' ')}
                                    </option>
                                  )}
                                </select>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                onClick={() => handleSaveMed(med.id)}
                                disabled={isSaving || !editDraft.drug_name.trim()}
                                className="inline-flex items-center px-3 py-1 rounded bg-terracotta text-cream text-[11px] font-semibold hover:bg-terracotta-dark disabled:opacity-60 transition-colors"
                              >
                                {isSaving ? (
                                  <Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Save className="w-3 h-3 mr-1" aria-hidden="true" />
                                )}
                                <span>Save</span>
                              </button>
                              <button
                                onClick={() => setEditingMedId(null)}
                                className="inline-flex items-center px-2.5 py-1 rounded bg-cream border border-espresso/20 text-[11px] font-semibold text-espresso hover:bg-espresso/5"
                              >
                                <X className="w-3 h-3 mr-1" aria-hidden="true" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Routine Anchor Timings (Editable) */}
            {patient && (
              <div className="p-5 bg-sand rounded-lg border border-espresso/15 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-espresso uppercase tracking-wider flex items-center">
                    <ClockIcon className="w-3.5 h-3.5 text-terracotta mr-1.5" aria-hidden="true" />
                    Routine Anchors
                  </h2>
                  {!editingAnchors ? (
                    <button
                      onClick={() => { setEditingAnchors(true); setAnchorError(null); }}
                      className="inline-flex items-center px-2 py-1 rounded bg-cream border border-espresso/15 text-[11px] font-semibold text-espresso hover:bg-espresso/5"
                    >
                      <Pencil className="w-3 h-3 mr-1" aria-hidden="true" />
                      Edit
                    </button>
                  ) : (
                    <div className="flex gap-1">
                      <button
                        onClick={handleSaveAnchorsClick}
                        disabled={savingAnchors}
                        className="inline-flex items-center px-2 py-1 rounded bg-terracotta text-cream text-[11px] font-semibold hover:bg-terracotta-dark disabled:opacity-60"
                      >
                        {savingAnchors ? (
                          <Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="w-3 h-3 mr-1" aria-hidden="true" />
                        )}
                        Save
                      </button>
                      <button
                        onClick={() => {
                          setEditingAnchors(false);
                          setShowAnchorRecalcPrompt(false);
                          setAnchorError(null);
                        }}
                        className="inline-flex items-center px-2 py-1 rounded bg-cream border border-espresso/15 text-[11px] font-semibold text-espresso hover:bg-espresso/5"
                      >
                        <X className="w-3 h-3 mr-1" aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {anchorError && (
                  <p className="mb-2 text-[11px] text-terracotta-dark font-medium">{anchorError}</p>
                )}

                {showAnchorRecalcPrompt && (
                  <div
                    role="dialog"
                    aria-label="Update existing medication timings"
                    className="mb-3 p-3 rounded-md bg-amber/15 border border-amber space-y-2.5 text-xs"
                  >
                    <p className="font-semibold text-espresso">
                      Update existing medication timings to match your new routine anchors?
                    </p>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={savingAnchors}
                        onClick={() => commitSaveAnchors(true)}
                        className="w-full px-3 py-1.5 rounded bg-terracotta text-cream font-semibold hover:bg-terracotta-dark disabled:opacity-60 transition-colors text-left"
                      >
                        Yes, Adjust Medication Timings
                      </button>
                      <button
                        type="button"
                        disabled={savingAnchors}
                        onClick={() => commitSaveAnchors(false)}
                        className="w-full px-3 py-1.5 rounded bg-cream border border-espresso/20 text-espresso font-semibold hover:bg-espresso/5 disabled:opacity-60 transition-colors text-left"
                      >
                        Keep Current Medication Timings
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(['breakfast_time', 'lunch_time', 'dinner_time', 'bedtime_time'] as const).map((key) => {
                    const label = key === 'breakfast_time' ? 'Breakfast' : key === 'lunch_time' ? 'Lunch' : key === 'dinner_time' ? 'Dinner' : 'Bedtime';
                    return (
                      <div key={key} className="p-2.5 bg-cream rounded border border-espresso/10">
                        <span className="text-espresso-muted block mb-0.5">{label}</span>
                        {editingAnchors ? (
                          <input
                            type="time"
                            value={anchorDraft[key]}
                            onChange={(e) => setAnchorDraft((d) => ({ ...d, [key]: e.target.value }))}
                            className="w-full bg-transparent font-mono font-bold text-espresso focus:outline-none focus:ring-1 focus:ring-terracotta rounded px-0.5"
                          />
                        ) : (
                          <span className="font-mono font-bold text-espresso">
                            {formatAmPm(patient[key])}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
