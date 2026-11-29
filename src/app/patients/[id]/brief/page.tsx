'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import {
  Printer,
  Copy,
  Check,
  AlertTriangle,
  Pill,
  ShieldCheck,
  Activity,
  Pencil,
  CheckCircle2,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { calculateAdherenceRate, determineImprovementStatus } from '@/lib/domain/metrics';
import { formatEmergencyContact } from '@/lib/domain/patient';
import { formatDateDDMMYYYY } from '@/lib/domain/date';
import { formatAmPm } from '@/lib/domain/time';
import { getMealLabel } from '@/lib/domain/meal-label';
import { MEAL_TIMING_OPTIONS } from '@/lib/domain/schedule';
import { loadClientInsightsCache, saveClientInsightsCache } from '@/lib/domain/insights-client-cache';
import { computeCheckinFingerprint } from '@/lib/domain/insights-cache';
import { getDateStrInTimeZone } from '@/lib/domain/timezone';

interface MedEditDraft {
  drug_name: string;
  dosage: string;
  frequency_type: string;
  meal_timing: string;
  verification_reason: string;
}

export default function DoctorVisitBriefPage() {
  const params = useParams();
  const router = useRouter();
  const patientId = params.id as string;
  const supabase = createClient();

  const [patient, setPatient] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [medications, setMedications] = useState<any[]>([]);
  const [checkins, setCheckins] = useState<any[]>([]);
  const [doses, setDoses] = useState<any[]>([]);
  const [, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Inline review & edit state for Flagged for Review medications
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<MedEditDraft>({
    drug_name: '',
    dosage: '',
    frequency_type: 'once_daily',
    meal_timing: 'after_meal',
    verification_reason: '',
  });
  const [savingMedId, setSavingMedId] = useState<string | null>(null);
  const [medActionError, setMedActionError] = useState<string | null>(null);

  // Personalized Gemini Condition-Tailored Report Insights (shared & gated by check-in state)
  const [briefInsights, setBriefInsights] = useState<any | null>(null);
  const [insightsUpToDate, setInsightsUpToDate] = useState(false);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const handleGenerateBriefInsights = async () => {
    if (insightsUpToDate) return;
    setIsGeneratingBrief(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/brief/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient_id: patientId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate personalized brief insights.');
      }
      setBriefInsights(data.insights);
      setInsightsUpToDate(Boolean(data.isUpToDate ?? true));
      // Persist to client cache so insights survive tab switches
      if (data.insights && data.checkinFingerprint) {
        saveClientInsightsCache(patientId, data.checkinFingerprint, data.insights);
      }
    } catch (err: unknown) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate insights.');
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  useEffect(() => {
    async function loadBriefData() {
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
          .eq('owner_id', user.id)
          .order('created_at', { ascending: false });
        setPatients(allPatients || []);

        const { data: currentP } = await supabase
          .from('patients')
          .select('*')
          .eq('id', patientId)
          .single();
        setPatient(currentP);

        const { data: meds } = await supabase
          .from('medications')
          .select('*')
          .eq('patient_id', patientId);
        setMedications(meds || []);

        const { data: checkinRows } = await supabase
          .from('condition_checkins')
          .select('*')
          .eq('patient_id', patientId)
          .order('checkin_date', { ascending: false })
          .limit(7);
        setCheckins(checkinRows || []);

        const { data: doseLogs } = await supabase
          .from('dose_logs')
          .select('scheduled_for, status')
          .eq('patient_id', patientId);
        setDoses(doseLogs || []);

        try {
          // Check client-side cache first (survives tab switches without a network round-trip)
          const fingerprint = computeCheckinFingerprint(checkinRows || []);
          const clientHit = loadClientInsightsCache(patientId, fingerprint);
          if (clientHit) {
            setBriefInsights(clientHit.insights);
            setInsightsUpToDate(clientHit.isUpToDate);
          } else {
            const cacheRes = await fetch(`/api/brief/insights?patient_id=${encodeURIComponent(patientId)}`);
            if (cacheRes.ok) {
              const cacheData = await cacheRes.json();
              if (cacheData.insights) {
                setBriefInsights(cacheData.insights);
                // Seed client cache for next tab switch
                if (cacheData.checkinFingerprint) {
                  saveClientInsightsCache(patientId, cacheData.checkinFingerprint, cacheData.insights);
                }
              }
              setInsightsUpToDate(Boolean(cacheData.isUpToDate));
            }
          }
        } catch {
          // Ignore silent cache load errors
        }
      } catch (err) {
        console.error('Error loading brief:', err);
      } finally {
        setLoading(false);
      }
    }

    if (patientId) {
      loadBriefData();
    }
  }, [patientId, router, supabase]);

  const verifiedMeds = useMemo(() => {
    return medications.filter((m) => m.verification_status === 'VERIFIED');
  }, [medications]);

  const reviewMeds = useMemo(() => {
    return medications.filter((m) => m.verification_status === 'NEEDS_REVIEW');
  }, [medications]);

  const adherence7 = useMemo(() => {
    return calculateAdherenceRate(
      doses.map((d) => ({ scheduled_for: d.scheduled_for, status: d.status })),
      7,
      patient?.timezone || 'UTC'
    );
  }, [doses, patient?.timezone]);

  const adherence30 = useMemo(() => {
    return calculateAdherenceRate(
      doses.map((d) => ({ scheduled_for: d.scheduled_for, status: d.status })),
      30,
      patient?.timezone || 'UTC'
    );
  }, [doses, patient?.timezone]);

  const trajectory = useMemo(() => {
    return determineImprovementStatus(
      checkins.map((c) => ({
        checkin_date: c.checkin_date,
        severity_score: c.severity_score,
        energy_score: c.energy_score,
      })),
      adherence7.missedCount
    );
  }, [checkins, adherence7]);

  const startEditingMed = (rm: any) => {
    setMedActionError(null);
    setEditingMedId(rm.id);
    setEditDraft({
      drug_name: rm.drug_name || '',
      dosage: rm.dosage || '',
      frequency_type: rm.frequency_type || 'once_daily',
      meal_timing: rm.meal_timing || 'after_meal',
      verification_reason: rm.verification_reason || '',
    });
  };

  const handleConfirmMedication = async (medId: string, payload: MedEditDraft) => {
    setMedActionError(null);
    setSavingMedId(medId);

    try {
      const res = await fetch(`/api/medications/${medId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drug_name: payload.drug_name.trim(),
          dosage: payload.dosage.trim() || null,
          frequency_type: payload.frequency_type,
          meal_timing: payload.meal_timing,
          verification_status: 'VERIFIED',
          verification_reason: payload.verification_reason.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to confirm medication.');
      }

      setMedications((prev) =>
        prev.map((m) => (m.id === medId ? data.medication : m))
      );
      if (editingMedId === medId) {
        setEditingMedId(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to update medication.';
      setMedActionError(msg);
    } finally {
      setSavingMedId(null);
    }
  };

  // Copy structured clinical summary to clipboard
  const handleCopySummary = () => {
    if (!patient) return;

    const summaryText = `
CAREBRIDGE CLINICAL VISIT BRIEF
================================
Patient: ${patient.full_name} | Age: ${patient.age || 'N/A'} | Blood Group: ${patient.blood_group || 'N/A'}
Emergency Contact: ${formatEmergencyContact(patient)}
Known Allergies: ${patient.allergies?.join(', ') || 'None reported'}
Chronic Conditions: ${patient.conditions?.join(', ') || 'None reported'}

ADHERENCE & CONDITION METRICS:
- 7-Day Adherence: ${adherence7.adherencePercentage}% (${adherence7.takenCount}/${adherence7.totalScheduled} doses taken, ${adherence7.missedCount} missed)
- 30-Day Adherence: ${adherence30.adherencePercentage}%
- Clinical Trajectory: ${trajectory.status} (Avg Severity: ${trajectory.averageSeverity}/10)
- Notes: ${trajectory.summary}

ACTIVE VERIFIED MEDICATIONS (${verifiedMeds.length}):
${verifiedMeds.map((m) => `- ${m.drug_name} ${m.dosage || ''} | ${m.frequency_type.replace(/_/g, ' ')} (${getMealLabel(m.meal_timing, m.frequency_type)}) | Slots: ${m.scheduled_times?.map(formatAmPm).join(', ') || 'SOS'}`).join('\n')}

FLAGGED FOR CLINICIAN REVIEW (${reviewMeds.length}):
${reviewMeds.length === 0 ? '- None' : reviewMeds.map((m) => `- ${m.drug_name} ${m.dosage || 'Dosage unclear'} | Reason: ${m.verification_reason || 'Requires clinician confirmation'}`).join('\n')}

RECENT VITALS & SYMPTOM CHECKPOINTS:
${checkins.map((c) => `- ${formatDateDDMMYYYY(c.checkin_date)}: Severity ${c.severity_score}/10, Energy ${c.energy_score}/10 | BP: ${c.vitals_json?.blood_pressure || 'N/A'}, Glucose: ${c.vitals_json?.blood_glucose || 'N/A'} | Note: ${c.voice_transcript || 'None'}`).join('\n')}
${
  briefInsights
    ? `
CONDITION-TAILORED CLINICAL OBSERVATIONS:
- Summary: ${briefInsights.condition_recovery_summary}
- Adherence Impact: ${briefInsights.adherence_impact_notes}
- Suggested Clinician Questions:
${(briefInsights.clinician_questions || []).map((q: string) => `  * ${q}`).join('\n')}
`
    : ''
}
MEDICAL DISCLAIMER:
CareBridge is a medication organization and adherence tracking tool—not an autonomous diagnosis or prescribing authority. Prepared for clinical consultation.
`.trim();

    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <div className="no-print">
        <Navbar currentPatientId={patientId} patients={patients} />
      </div>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 print-page animate-page-in">
        {/* Top Controls (Hidden during print) */}
        <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between pb-6 border-b border-espresso/15 gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-espresso">
              1-Page Doctor Visit Brief
            </h1>
            <p className="mt-1 text-sm text-espresso-muted">
              Structured clinical handoff summary for consultations with{' '}
              <span className="font-semibold text-espresso">{patient?.full_name}</span>&apos;s physician.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isGeneratingBrief || insightsUpToDate}
              onClick={handleGenerateBriefInsights}
              title={
                insightsUpToDate
                  ? 'Up to date with latest check-in — log a new check-in to generate updated insights'
                  : 'Generate condition-tailored insights'
              }
              className="inline-flex items-center whitespace-nowrap px-3 py-2 rounded-md bg-amber text-espresso text-xs font-bold hover:opacity-90 disabled:opacity-60 shadow-2xs transition-opacity"
            >
              {isGeneratingBrief ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" aria-hidden="true" />
              ) : insightsUpToDate ? (
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isGeneratingBrief
                  ? 'Generating...'
                  : insightsUpToDate
                  ? 'Insights Up to Date'
                  : 'Condition-Tailored Insights'}
              </span>
            </button>

            <button
              onClick={handleCopySummary}
              className="inline-flex items-center whitespace-nowrap px-3 py-2 rounded-md bg-cream border border-espresso/20 text-xs font-semibold text-espresso hover:bg-espresso/5 shadow-2xs transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex items-center whitespace-nowrap px-3.5 py-2 rounded-md bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark shadow-xs transition-colors"
            >
              <Printer className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {/* Printable 1-Page Document Container */}
        <div className="mt-6 bg-sand rounded-xl border border-espresso/20 p-4 sm:p-8 shadow-sm print-card space-y-6">
          {/* Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 border-b-2 border-espresso/20 pb-4">
            <div>
              <div className="flex items-center space-x-2 text-terracotta font-extrabold text-lg">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                <span>CareBridge Clinical Handoff Brief</span>
              </div>
              <h2 className="text-2xl font-black text-espresso mt-1">
                {patient?.full_name || 'Patient'}
              </h2>
              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-espresso-muted font-medium">
                <span>Age: {patient?.age || 'N/A'}</span>
                <span>Blood Group: {patient?.blood_group || 'N/A'}</span>
                <span>Emergency Contact: {formatEmergencyContact(patient, 'None')}</span>
              </div>
            </div>

            <div className="text-right text-xs text-espresso-muted">
              <div>Date Generated: {formatDateDDMMYYYY(getDateStrInTimeZone(new Date(), patient?.timezone || 'UTC'))}</div>
              <div>Report Type: Medication Adherence &amp; Symptom Brief</div>
            </div>
          </div>

          {/* Clinical Profile Badges */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3 bg-cream rounded-md border border-espresso/15">
              <span className="text-xs font-bold uppercase tracking-wider text-espresso-muted block mb-1">
                Chronic Conditions
              </span>
              <p className="text-xs font-semibold text-espresso">
                {patient?.conditions && patient.conditions.length > 0
                  ? patient.conditions.join(', ')
                  : 'No chronic conditions recorded'}
              </p>
            </div>

            <div className="p-3 bg-cream rounded-md border border-espresso/15">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-dark block mb-1">
                Known Drug Allergies
              </span>
              <p className="text-xs font-bold text-espresso">
                {patient?.allergies && patient.allergies.length > 0
                  ? patient.allergies.join(', ')
                  : 'No known drug allergies'}
              </p>
            </div>
          </div>

          {/* Adherence & Recovery Analytics Strip */}
          <div className="grid grid-cols-3 gap-4 border-y border-espresso/15 py-4 text-center">
            <div>
              <span className="text-[11px] font-bold uppercase text-espresso-muted block">
                7-Day Adherence
              </span>
              <span className="text-2xl font-black text-terracotta">
                {adherence7.adherencePercentage}%
              </span>
              <span className="text-[10px] text-espresso-muted block">
                {adherence7.missedCount} Missed Doses
              </span>
            </div>

            <div>
              <span className="text-[11px] font-bold uppercase text-espresso-muted block">
                30-Day Adherence
              </span>
              <span className="text-2xl font-black text-espresso">
                {adherence30.adherencePercentage}%
              </span>
              <span className="text-[10px] text-espresso-muted block">
                {adherence30.takenCount} / {adherence30.totalScheduled} Taken
              </span>
            </div>

            <div>
              <span className="text-[11px] font-bold uppercase text-espresso-muted block">
                Recovery Trajectory
              </span>
              <span className="text-lg font-bold text-espresso block mt-1">
                {trajectory.status}
              </span>
              <span className="text-[10px] text-espresso-muted block">
                Avg Severity: {trajectory.averageSeverity} / 10
              </span>
            </div>
          </div>

          {/* Active Verified Medications */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-espresso mb-2 flex items-center">
              <Pill className="w-4 h-4 text-terracotta mr-1.5" aria-hidden="true" />
              <span>Active Verified Medication Regimen ({verifiedMeds.length})</span>
            </h3>

            {verifiedMeds.length === 0 ? (
              <p className="text-xs text-espresso-muted italic">No active verified medications on record.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-espresso/20 bg-sand-dark font-bold text-espresso">
                    <th className="py-2 px-2">Medication</th>
                    <th className="py-2 px-2">Dosage</th>
                    <th className="py-2 px-2">Frequency &amp; Meal Timing</th>
                    <th className="py-2 px-2">Daily Scheduled Times</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-espresso/10">
                  {verifiedMeds.map((m) => (
                    <tr key={m.id} className="bg-cream">
                      <td className="py-2 px-2 font-bold text-espresso">{m.drug_name}</td>
                      <td className="py-2 px-2 text-espresso font-medium">{m.dosage || 'Prescribed dose'}</td>
                      <td className="py-2 px-2 text-espresso">
                        {m.frequency_type.replace(/_/g, ' ')} ({getMealLabel(m.meal_timing, m.frequency_type)})
                      </td>
                      <td className="py-2 px-2 font-mono font-semibold text-espresso">
                        {m.is_sos ? 'As Needed (SOS)' : m.scheduled_times?.map(formatAmPm).join(', ') || 'No slots'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Flagged Items for Clinician Review (Inline Review, Edit & Confirm) */}
          {reviewMeds.length > 0 && (
            <div className="p-4 rounded-md bg-amber/15 border border-amber space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-xs font-bold text-espresso">
                  <AlertTriangle className="w-4 h-4 text-amber-dark" aria-hidden="true" />
                  <span>Flagged for Clinician Review / Discrepancies ({reviewMeds.length})</span>
                </div>
                <span className="no-print text-[11px] text-espresso-muted">
                  Edit fields and confirm to activate in regimen
                </span>
              </div>

              {medActionError && (
                <div className="p-2 rounded bg-terracotta/15 border border-terracotta/30 text-xs text-terracotta-dark font-medium">
                  {medActionError}
                </div>
              )}

              <ul className="divide-y divide-amber/30 text-xs">
                {reviewMeds.map((rm) => {
                  const isEditing = editingMedId === rm.id;
                  const isSaving = savingMedId === rm.id;

                  return (
                    <li key={rm.id} className="py-3 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div>
                          <span className="font-bold text-espresso">{rm.drug_name}</span>{' '}
                          <span className="text-espresso-muted">({rm.dosage || 'Dosage unverified'})</span>
                          <span className="ml-2 text-[11px] text-espresso-muted">
                            {rm.frequency_type?.replace('_', ' ')} • {rm.meal_timing?.replace('_', ' ')}
                          </span>
                          <p className="text-[11px] text-espresso-muted mt-0.5">
                            Reason: {rm.verification_reason || 'Discrepancy detected during multimodal intake'}
                          </p>
                        </div>

                        <div className="no-print flex items-center space-x-2 shrink-0">
                          {!isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditingMed(rm)}
                                className="inline-flex items-center px-2.5 py-1 rounded bg-cream border border-espresso/20 text-[11px] font-semibold text-espresso hover:bg-espresso/5 transition-colors"
                              >
                                <Pencil className="w-3 h-3 mr-1" aria-hidden="true" />
                                <span>Review &amp; Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() =>
                                  handleConfirmMedication(rm.id, {
                                    drug_name: rm.drug_name,
                                    dosage: rm.dosage || '',
                                    frequency_type: rm.frequency_type || 'once_daily',
                                    meal_timing: rm.meal_timing || 'after_meal',
                                    verification_reason: rm.verification_reason || '',
                                  })
                                }
                                className="inline-flex items-center px-2.5 py-1 rounded bg-terracotta text-cream text-[11px] font-semibold hover:bg-terracotta-dark disabled:opacity-60 transition-colors"
                              >
                                {isSaving ? (
                                  <Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden="true" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3 mr-1" aria-hidden="true" />
                                )}
                                <span>Confirm</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingMedId(null)}
                              className="inline-flex items-center px-2 py-1 rounded bg-cream border border-espresso/20 text-[11px] font-semibold text-espresso-muted hover:text-espresso"
                            >
                              <X className="w-3 h-3 mr-1" aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="no-print p-3 rounded-md bg-cream border border-espresso/20 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-espresso mb-1">
                                Drug Name
                              </label>
                              <input
                                type="text"
                                value={editDraft.drug_name}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, drug_name: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-sand border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-espresso mb-1">
                                Dosage
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. 500 mg"
                                value={editDraft.dosage}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, dosage: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-sand border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-espresso mb-1">
                                Frequency
                              </label>
                              <select
                                value={editDraft.frequency_type}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, frequency_type: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-sand border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                              >
                                <option value="once_daily">Once Daily</option>
                                <option value="twice_daily">Twice Daily</option>
                                <option value="thrice_daily">Thrice Daily</option>
                                <option value="four_times_daily">Four Times Daily</option>
                                <option value="as_needed_sos">As Needed (SOS)</option>
                                <option value="custom">Custom</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-espresso mb-1">
                                Meal Timing
                              </label>
                              <select
                                value={editDraft.meal_timing}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, meal_timing: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-sand border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                              >
                                {MEAL_TIMING_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                                {!MEAL_TIMING_OPTIONS.some((o) => o.value === editDraft.meal_timing) && (
                                  <option value={editDraft.meal_timing}>{editDraft.meal_timing?.replace(/_/g, ' ')}</option>
                                )}
                              </select>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                            <div className="flex-1">
                              <label className="block text-[11px] font-semibold text-espresso mb-1">
                                Verification Notes
                              </label>
                              <input
                                type="text"
                                placeholder="Clinician / caregiver verification notes"
                                value={editDraft.verification_reason}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, verification_reason: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 bg-sand border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={isSaving || !editDraft.drug_name.trim()}
                              onClick={() => handleConfirmMedication(rm.id, editDraft)}
                              className="inline-flex items-center px-3.5 py-1.5 rounded bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark disabled:opacity-60 transition-colors shrink-0"
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                              )}
                              <span>Save &amp; Confirm</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Recent Vitals & Symptom Checkpoints */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-espresso mb-2 flex items-center">
              <Activity className="w-4 h-4 text-terracotta mr-1.5" aria-hidden="true" />
              <span>Recent Vitals &amp; Symptom Checkpoints</span>
            </h3>

            {checkins.length === 0 ? (
              <p className="text-xs text-espresso-muted italic">No condition check-ins recorded yet.</p>
            ) : (
              <div className="space-y-1.5">
                {checkins.slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 bg-cream rounded border border-espresso/10 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                  >
                    <div className="flex items-center space-x-3">
                      <span className="font-bold text-espresso">{formatDateDDMMYYYY(c.checkin_date)}</span>
                      <span className="text-espresso-muted">
                        Severity: <strong>{c.severity_score}/10</strong> | Energy: {c.energy_score}/10
                      </span>
                    </div>

                    <div className="flex items-center space-x-3 text-espresso-muted">
                      {c.vitals_json?.blood_pressure && (
                        <span>BP: <strong>{c.vitals_json.blood_pressure}</strong></span>
                      )}
                      {c.vitals_json?.blood_glucose && (
                        <span>Glucose: <strong>{c.vitals_json.blood_glucose}</strong></span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Condition-Tailored Clinical Insights (Gemini) */}
          {briefError && (
            <div className="no-print p-3 rounded bg-terracotta/10 border border-terracotta/30 text-xs text-terracotta-dark font-medium">
              {briefError}
            </div>
          )}

          {briefInsights && (
            <div className="p-4 rounded-md bg-cream border border-espresso/20 space-y-3">
              <div className="flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-terracotta-dark">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Condition-Tailored Recovery &amp; Visit Preparation</span>
              </div>
              <p className="text-xs text-espresso leading-relaxed">
                {briefInsights.condition_recovery_summary}
              </p>
              <p className="text-xs text-espresso-muted leading-relaxed">
                <strong className="text-espresso">Adherence Impact: </strong>
                {briefInsights.adherence_impact_notes}
              </p>

              {briefInsights.condition_focused_highlights?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {briefInsights.condition_focused_highlights.map((item: any, i: number) => (
                    <div key={i} className="p-2.5 rounded bg-sand border border-espresso/15 text-xs">
                      <div className="font-bold text-espresso">{item.condition}</div>
                      <p className="text-espresso-muted mt-0.5">{item.status_note}</p>
                    </div>
                  ))}
                </div>
              )}

              {briefInsights.clinician_questions?.length > 0 && (
                <div className="pt-2 border-t border-espresso/10">
                  <span className="text-[11px] font-bold uppercase text-espresso-muted block mb-1">
                    Suggested Questions for Clinician
                  </span>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-espresso">
                    {briefInsights.clinician_questions.map((q: string, idx: number) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Clinical Disclaimer */}
          <div className="pt-4 border-t border-espresso/20 text-[10px] text-espresso-muted leading-tight">
            <strong>Clinical Safety Disclaimer: </strong>
            CareBridge is a medication organization, adherence tracking, and clinical summary tool—not an autonomous medical diagnosis or prescribing authority. All schedules and clinical notes require verification by licensed healthcare providers.
          </div>
        </div>
      </main>
    </div>
  );
}
