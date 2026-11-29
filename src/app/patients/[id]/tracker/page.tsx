'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { SymptomTrendChart } from '@/components/SymptomTrendChart';
import {
  LineChart,
  Activity,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  CheckCircle2,
  Save,
  Loader2,
  Mic,
  Square,
  Upload,
  Sparkles,
  X,
  FileAudio,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  calculateAdherenceRate,
  determineImprovementStatus,
  CheckinRecord,
  DoseRecord,
} from '@/lib/domain/metrics';
import { loadClientInsightsCache, saveClientInsightsCache } from '@/lib/domain/insights-client-cache';
import { computeCheckinFingerprint } from '@/lib/domain/insights-cache';
import { getDateStrInTimeZone } from '@/lib/domain/timezone';

export default function ConditionTrackerPage() {
  const params = useParams();
  const router = useRouter();
  const patientId = params.id as string;
  const supabase = createClient();

  const [patient, setPatient] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [checkins, setCheckins] = useState<any[]>([]);
  const [doses, setDoses] = useState<any[]>([]);
  const [, setLoading] = useState(true);

  // Daily Check-in Form State
  const [severity, setSeverity] = useState<number>(4);
  const [energy, setEnergy] = useState<number>(6);
  const [bloodPressure, setBloodPressure] = useState('');
  const [bloodGlucose, setBloodGlucose] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [symptomNotes, setSymptomNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Voice Recording & File Upload State (in-memory only)
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [attachedFileUrl, setAttachedFileUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Time Window filter for adherence
  const [timeWindow, setTimeWindow] = useState<7 | 14 | 30>(7);

  // Personalized Gemini Condition Insights State (shared & gated by check-in state)
  const [personalizedInsights, setPersonalizedInsights] = useState<any | null>(null);
  const [insightsUpToDate, setInsightsUpToDate] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const fetchCachedInsights = async (checkinRows?: any[]) => {
    try {
      const rows = checkinRows ?? checkins;
      const fingerprint = computeCheckinFingerprint(rows);
      // Check client-side cache first (survives tab switches without a network call)
      const clientHit = loadClientInsightsCache(patientId, fingerprint);
      if (clientHit) {
        setPersonalizedInsights(clientHit.insights);
        setInsightsUpToDate(clientHit.isUpToDate);
        return;
      }
      const res = await fetch(`/api/brief/insights?patient_id=${encodeURIComponent(patientId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.insights) {
        setPersonalizedInsights(data.insights);
        // Also seed client cache so the next tab switch is instant
        if (data.checkinFingerprint) {
          saveClientInsightsCache(patientId, data.checkinFingerprint, data.insights);
        }
      }
      setInsightsUpToDate(Boolean(data.isUpToDate));
    } catch {
      // Ignore silent cache load errors
    }
  };

  const handleGenerateInsights = async () => {
    if (insightsUpToDate) return;
    setIsGeneratingInsights(true);
    setInsightsError(null);
    try {
      const res = await fetch('/api/brief/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient_id: patientId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate personalized insights.');
      }
      setPersonalizedInsights(data.insights);
      setInsightsUpToDate(Boolean(data.isUpToDate ?? true));
      // Persist to client cache so insights survive tab switches
      if (data.insights && data.checkinFingerprint) {
        saveClientInsightsCache(patientId, data.checkinFingerprint, data.insights);
      }
    } catch (err: unknown) {
      setInsightsError(err instanceof Error ? err.message : 'Unable to generate insights.');
    } finally {
      setIsGeneratingInsights(false);
    }
  };

  const loadTrackerData = async () => {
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

      const { data: checkinRows } = await supabase
        .from('condition_checkins')
        .select('*')
        .eq('patient_id', patientId)
        .order('checkin_date', { ascending: true });
      setCheckins(checkinRows || []);

      const { data: doseLogs } = await supabase
        .from('dose_logs')
        .select('scheduled_for, status')
        .eq('patient_id', patientId);
      setDoses(doseLogs || []);

      await fetchCachedInsights(checkinRows || []);
    } catch (err) {
      console.error('Error loading condition data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (patientId) {
      loadTrackerData();
    }
  }, [patientId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const startVoiceRecording = async () => {
    setMediaError(null);
    setExtractNotice(null);
    audioChunksRef.current = [];
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaError('Audio recording is not supported in this browser. Please upload an audio or report file.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
        const file = new File([audioBlob], `checkin-voice-${Date.now()}.${ext}`, { type: mimeType });
        setAttachedFileUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return URL.createObjectURL(audioBlob);
        });
        setAttachedFile(file);
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMediaError('Microphone permission denied or unavailable. You can upload an audio or image file instead.');
    }
  };

  const stopVoiceRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMediaError(null);
    setExtractNotice(null);
    const file = e.target.files?.[0];
    if (file) {
      setAttachedFileUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return file.type.startsWith('audio/') || file.type.startsWith('image/')
          ? URL.createObjectURL(file)
          : null;
      });
      setAttachedFile(file);
    }
    e.target.value = '';
  };

  const handleExtractMedia = async (autoSave: boolean) => {
    if (!attachedFile && !symptomNotes.trim()) {
      setMediaError('Please record a voice note, attach a file, or enter notes first.');
      return;
    }

    setIsExtracting(true);
    setMediaError(null);
    setExtractNotice(null);

    try {
      const formData = new FormData();
      formData.append('patient_id', patientId);
      formData.append('auto_save', autoSave ? 'true' : 'false');
      if (symptomNotes.trim()) {
        formData.append('text_note', symptomNotes.trim());
      }
      if (attachedFile) {
        formData.append('files', attachedFile);
      }

      const res = await fetch('/api/checkins/analyze', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze check-in media.');
      }

      const ext = data.extracted;
      if (ext) {
        setSeverity(ext.severity_score);
        setEnergy(ext.energy_score);
        if (ext.blood_pressure) setBloodPressure(ext.blood_pressure);
        if (ext.blood_glucose) setBloodGlucose(ext.blood_glucose);
        if (ext.heart_rate) setHeartRate(ext.heart_rate);
        if (ext.voice_transcript) {
          setSymptomNotes(ext.voice_transcript);
        } else if (ext.ai_summary) {
          setSymptomNotes(ext.ai_summary);
        }
      }

      if (autoSave && data.saved_checkin) {
        setAttachedFile(null);
        setSubmitSuccess(true);
        setExtractNotice(
          ext?.condition_insights
            ? `Logged directly: ${ext.condition_insights}`
            : 'Extracted from media and logged directly to your condition tracker.'
        );
        await loadTrackerData();
        setTimeout(() => setSubmitSuccess(false), 3500);
      } else {
        setExtractNotice(
          ext?.condition_insights
            ? `Pre-filled (${ext.condition_insights}). Review and click "Log Daily Check-In" to save.`
            : 'Fields pre-filled from your recording/file. Review and click "Log Daily Check-In" to save.'
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to process media.';
      setMediaError(message);
    } finally {
      setIsExtracting(false);
    }
  };

  // Submit Daily Check-in
  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setIsSubmitting(true);
    setSubmitSuccess(false);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const vitals: Record<string, string> = {};
      if (bloodPressure.trim()) vitals.blood_pressure = bloodPressure.trim();
      if (bloodGlucose.trim()) vitals.blood_glucose = bloodGlucose.trim();
      if (heartRate.trim()) vitals.heart_rate = heartRate.trim();

      const todayStr = getDateStrInTimeZone(new Date(), patient?.timezone || 'UTC');

      const { error } = await supabase.from('condition_checkins').insert({
        patient_id: patientId,
        owner_id: user.id,
        checkin_date: todayStr,
        severity_score: severity,
        energy_score: energy,
        vitals_json: vitals,
        voice_transcript: symptomNotes.trim() || null,
        ai_summary: `Recorded symptom severity: ${severity}/10, energy: ${energy}/10.`,
      });

      if (error) throw error;

      setSubmitSuccess(true);
      setAttachedFile(null);
      setExtractNotice(null);
      await loadTrackerData();
      setSymptomNotes('');
      setTimeout(() => setSubmitSuccess(false), 3000);
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to submit check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Deterministic Analytics
  const adherenceStats = useMemo(() => {
    const formattedDoses: DoseRecord[] = doses.map((d) => ({
      scheduled_for: d.scheduled_for,
      status: d.status,
    }));
    return calculateAdherenceRate(formattedDoses, timeWindow, patient?.timezone || 'UTC');
  }, [doses, timeWindow, patient?.timezone]);

  const improvementAnalysis = useMemo(() => {
    const formattedCheckins: CheckinRecord[] = checkins.map((c) => ({
      checkin_date: c.checkin_date,
      severity_score: c.severity_score,
      energy_score: c.energy_score,
    }));
    return determineImprovementStatus(formattedCheckins, adherenceStats.missedCount);
  }, [checkins, adherenceStats]);

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <Navbar currentPatientId={patientId} patients={patients} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 animate-page-in">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-espresso">
            Condition &amp; Recovery Tracker
          </h1>
          <p className="mt-1 text-sm text-espresso-muted">
            Track daily symptom severity, medication adherence trends, and clinical recovery status for{' '}
            <span className="font-semibold text-espresso">{patient?.full_name}</span>.
          </p>
        </div>

        {/* Analytics Summary Banner */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {/* Metric 1: Adherence Rate */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-espresso-muted">
                  Adherence Rate
                </span>
                <select
                  value={timeWindow}
                  onChange={(e) => setTimeWindow(parseInt(e.target.value) as 7 | 14 | 30)}
                  className="text-xs bg-cream border border-espresso/20 rounded px-2 py-0.5 text-espresso focus:outline-none"
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={14}>Last 14 Days</option>
                  <option value={30}>Last 30 Days</option>
                </select>
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-4xl font-extrabold text-terracotta">
                  {adherenceStats.adherencePercentage}%
                </span>
                <span className="text-xs text-espresso-muted">
                  ({adherenceStats.takenCount} / {adherenceStats.totalScheduled} doses)
                </span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-espresso/10 text-xs text-espresso-muted flex items-center space-x-2">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-600" />
              <span>{adherenceStats.takenCount} Taken</span>
              <span className="inline-block w-2 h-2 rounded-full bg-rose-600 ml-2" />
              <span>{adherenceStats.missedCount} Missed</span>
            </div>
          </div>

          {/* Metric 2: Improvement Trajectory Status Badge */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-espresso-muted block mb-2">
                Recovery Trajectory
              </span>
              <div className="inline-flex items-center rounded-md text-sm font-bold shadow-2xs">
                {improvementAnalysis.status === 'Improving' ? (
                  <span className="inline-flex items-center text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded">
                    <TrendingUp
                      className="w-4 h-4 mr-1.5 text-emerald-700"
                      aria-hidden="true"
                      data-testid="trajectory-improving-icon"
                    />
                    <span>Improving</span>
                  </span>
                ) : improvementAnalysis.status === 'Needs Attention' ? (
                  <span className="inline-flex items-center text-rose-900 bg-rose-100 px-2.5 py-1 rounded">
                    {improvementAnalysis.severityDelta > 0 ? (
                      <TrendingDown
                        className="w-4 h-4 mr-1.5 text-rose-700"
                        aria-hidden="true"
                        data-testid="trajectory-worsening-icon"
                      />
                    ) : (
                      <AlertTriangle
                        className="w-4 h-4 mr-1.5 text-rose-700"
                        aria-hidden="true"
                        data-testid="trajectory-alert-icon"
                      />
                    )}
                    <span>Needs Attention</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center text-espresso bg-amber/20 px-2.5 py-1 rounded">
                    <Minus className="w-4 h-4 mr-1.5 text-amber-dark" aria-hidden="true" />
                    <span>Stable</span>
                  </span>
                )}
              </div>
            </div>
            <p className="mt-3 text-xs text-espresso-muted leading-relaxed">
              {improvementAnalysis.summary}
            </p>
          </div>

          {/* Metric 3: Average Severity */}
          <div className="bg-sand p-6 rounded-lg border border-espresso/15 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-espresso-muted block mb-2">
                Average Symptom Severity
              </span>
              <div className="flex items-baseline space-x-2">
                <span className="text-4xl font-extrabold text-espresso">
                  {improvementAnalysis.averageSeverity}
                </span>
                <span className="text-xs text-espresso-muted">/ 10 Scale</span>
              </div>
            </div>
            <p className="mt-3 text-xs text-espresso-muted">
              Computed across {checkins.length} recorded daily check-in checkpoints.
            </p>
          </div>
        </div>

        {/* Grid: Check-In Form (Left) & Trend Visualization (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Daily Check-In Form */}
          <div className="bg-sand p-6 rounded-xl border border-espresso/15 shadow-sm space-y-4">
            <div className="flex items-center space-x-2 border-b border-espresso/10 pb-3">
              <Activity className="w-5 h-5 text-terracotta" aria-hidden="true" />
              <h2 className="text-base font-bold text-espresso">Log Today&apos;s Check-In</h2>
            </div>

            {submitSuccess && (
              <div className="p-3 rounded-md bg-emerald-50 border border-emerald-300 text-xs text-emerald-800 flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Daily condition check-in logged successfully!</span>
              </div>
            )}

            {/* In-Memory Voice Recording & File Upload Auto-Fill */}
            <div className="p-3.5 rounded-lg bg-cream border border-espresso/15 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-espresso flex items-center">
                    <Sparkles className="w-3.5 h-3.5 mr-1.5 text-terracotta" aria-hidden="true" />
                    <span>Voice Note or Vitals Report Auto-Fill</span>
                  </h3>
                  <p className="text-[11px] text-espresso-muted">
                    Processed in memory via Gemini—raw audio/files are never stored.
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={startVoiceRecording}
                      className="inline-flex items-center px-2.5 py-1.5 rounded-md bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark transition-colors"
                    >
                      <Mic className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      <span>Record Voice</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopVoiceRecording}
                      className="inline-flex items-center px-2.5 py-1.5 rounded-md bg-espresso text-cream text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      <Square className="w-3 h-3 mr-1.5 fill-current" aria-hidden="true" />
                      <span>Stop ({formatDuration(recordingSeconds)})</span>
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,image/*,.pdf"
                    onChange={handleFileChange}
                    className="sr-only"
                    aria-label="Upload audio, image, or report file"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center px-2.5 py-1.5 rounded-md bg-sand border border-espresso/20 text-xs font-semibold text-espresso hover:bg-espresso/5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                    <span>Upload File</span>
                  </button>
                </div>
              </div>

              {attachedFile && (
                <div className="p-2.5 rounded bg-sand border border-espresso/15 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 truncate">
                      <FileAudio className="w-3.5 h-3.5 text-terracotta shrink-0" aria-hidden="true" />
                      <span className="font-medium text-espresso truncate">{attachedFile.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (attachedFileUrl && attachedFileUrl.startsWith('blob:')) {
                          URL.revokeObjectURL(attachedFileUrl);
                        }
                        setAttachedFileUrl(null);
                        setAttachedFile(null);
                      }}
                      aria-label="Remove attached file"
                      className="text-espresso-muted hover:text-espresso ml-2"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  {attachedFileUrl && attachedFile.type.startsWith('audio/') && (
                    <audio controls src={attachedFileUrl} className="w-full h-8" aria-label="Preview recorded or uploaded audio" />
                  )}
                  {attachedFileUrl && attachedFile.type.startsWith('image/') && (
                    <div className="rounded overflow-hidden border border-espresso/10 bg-cream max-h-40 flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={attachedFileUrl} alt="Attached report preview" className="max-h-40 object-contain" />
                    </div>
                  )}
                </div>
              )}

              {(attachedFile || symptomNotes.trim().length > 0) && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isExtracting || isRecording}
                    onClick={() => handleExtractMedia(false)}
                    className="inline-flex items-center px-2.5 py-1.5 rounded-md bg-sand border border-espresso/20 text-xs font-semibold text-espresso hover:bg-espresso/5 disabled:opacity-60 transition-colors"
                  >
                    {isExtracting ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-dark" aria-hidden="true" />
                    )}
                    <span>Extract &amp; Pre-fill</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExtracting || isRecording}
                    onClick={() => handleExtractMedia(true)}
                    className="inline-flex items-center px-2.5 py-1.5 rounded-md bg-amber text-espresso text-xs font-bold hover:opacity-90 disabled:opacity-60 transition-opacity"
                  >
                    {isExtracting ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                    )}
                    <span>Extract &amp; Log Directly</span>
                  </button>
                </div>
              )}

              {mediaError && (
                <p className="text-[11px] text-terracotta-dark font-medium">{mediaError}</p>
              )}
              {extractNotice && (
                <p className="text-[11px] text-emerald-800 font-medium">{extractNotice}</p>
              )}
            </div>

            <form onSubmit={handleSubmitCheckin} className="space-y-4">
              {submitError && (
                <p role="alert" className="rounded-md border border-terracotta/30 bg-terracotta/10 px-3 py-2 text-xs text-terracotta-dark">
                  {submitError}
                </p>
              )}
              {/* Severity Slider */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label htmlFor="severity-slider" className="text-xs font-bold text-espresso">
                    Symptom Severity (1 = None, 10 = Severe)
                  </label>
                  <span className="font-mono text-sm font-bold text-terracotta bg-cream px-2 py-0.5 rounded border border-espresso/15">
                    {severity} / 10
                  </span>
                </div>
                <input
                  id="severity-slider"
                  type="range"
                  min="1"
                  max="10"
                  value={severity}
                  onChange={(e) => setSeverity(parseInt(e.target.value))}
                  className="w-full accent-terracotta cursor-pointer"
                />
              </div>

              {/* Energy Level Slider */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label htmlFor="energy-slider" className="text-xs font-bold text-espresso">
                    Energy &amp; Comfort Level (1 = Low, 10 = High)
                  </label>
                  <span className="font-mono text-sm font-bold text-amber-dark bg-cream px-2 py-0.5 rounded border border-espresso/15">
                    {energy} / 10
                  </span>
                </div>
                <input
                  id="energy-slider"
                  type="range"
                  min="1"
                  max="10"
                  value={energy}
                  onChange={(e) => setEnergy(parseInt(e.target.value))}
                  className="w-full accent-amber cursor-pointer"
                />
              </div>

              {/* Vitals Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label htmlFor="bp-input" className="block text-xs font-semibold text-espresso">
                    Blood Pressure
                  </label>
                  <input
                    id="bp-input"
                    type="text"
                    placeholder="120/80"
                    value={bloodPressure}
                    onChange={(e) => setBloodPressure(e.target.value)}
                    className="mt-1 block w-full px-2.5 py-1.5 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="glucose-input" className="block text-xs font-semibold text-espresso">
                    Blood Glucose
                  </label>
                  <input
                    id="glucose-input"
                    type="text"
                    placeholder="115 mg/dL"
                    value={bloodGlucose}
                    onChange={(e) => setBloodGlucose(e.target.value)}
                    className="mt-1 block w-full px-2.5 py-1.5 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="hr-input" className="block text-xs font-semibold text-espresso">
                    Heart Rate
                  </label>
                  <input
                    id="hr-input"
                    type="text"
                    placeholder="72 bpm"
                    value={heartRate}
                    onChange={(e) => setHeartRate(e.target.value)}
                    className="mt-1 block w-full px-2.5 py-1.5 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                  />
                </div>
              </div>

              {/* Symptom Notes */}
              <div>
                <label htmlFor="notes-input" className="block text-xs font-semibold text-espresso">
                  Observations or Symptoms Noted
                </label>
                <textarea
                  id="notes-input"
                  rows={2}
                  placeholder="e.g. Mild headache in the afternoon, resolved after resting."
                  value={symptomNotes}
                  onChange={(e) => setSymptomNotes(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded text-xs text-espresso focus:ring-1 focus:ring-terracotta focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center px-4 py-2 rounded-md bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark shadow-xs transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
                      <span>Log Daily Check-In</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Interactive Trend Visualization */}
          <div className="bg-sand p-6 rounded-xl border border-espresso/15 shadow-sm space-y-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-espresso/10 pb-3">
                <div className="flex items-center space-x-2">
                  <LineChart className="w-5 h-5 text-terracotta" aria-hidden="true" />
                  <h2 className="text-base font-bold text-espresso">Symptom Severity Trend</h2>
                </div>
                <span className="text-xs text-espresso-muted">Hover points for details • Lower is better</span>
              </div>

              {checkins.length === 0 ? (
                <div className="py-16 text-center text-xs text-espresso-muted">
                  No check-ins recorded yet. Log your first check-in on the left or seed sample data.
                </div>
              ) : (
                <div className="mt-4">
                  <SymptomTrendChart checkins={checkins} />
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-espresso/10 text-[11px] text-espresso-muted">
              Trend trajectory is evaluated deterministically using historical checkpoints and adherence logs.
            </div>
          </div>
        </div>

        {/* Personalized Condition & Recovery Insights (Gemini) */}
        <div className="mt-8 bg-sand p-6 rounded-xl border border-espresso/15 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-espresso/10 pb-3">
            <div>
              <h2 className="text-base font-bold text-espresso flex items-center">
                <Sparkles className="w-4 h-4 mr-2 text-terracotta" aria-hidden="true" />
                <span>Personalized Condition &amp; Recovery Insights</span>
              </h2>
              <p className="text-xs text-espresso-muted mt-0.5">
                Tailored to {patient?.full_name || 'this patient'}&apos;s recorded conditions:{' '}
                <span className="font-semibold text-espresso">
                  {patient?.conditions?.length > 0 ? patient.conditions.join(', ') : 'General recovery'}
                </span>
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <button
                type="button"
                disabled={isGeneratingInsights || insightsUpToDate}
                onClick={handleGenerateInsights}
                className="inline-flex items-center px-3.5 py-2 rounded-md bg-terracotta text-cream text-xs font-semibold hover:bg-terracotta-dark disabled:opacity-60 transition-colors shrink-0"
              >
                {isGeneratingInsights ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                    <span>Analyzing...</span>
                  </>
                ) : insightsUpToDate ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    <span>Insights Up to Date</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                    <span>Generate Condition Insights</span>
                  </>
                )}
              </button>
              {insightsUpToDate && (
                <span className="text-[11px] text-espresso-muted">
                  Up to date with latest check-in — log a new check-in to generate updated insights
                </span>
              )}
            </div>
          </div>

          {insightsError && (
            <p className="text-xs text-terracotta-dark font-medium">{insightsError}</p>
          )}

          {personalizedInsights ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg bg-cream border border-espresso/15">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-espresso-muted block mb-1">
                    Condition Recovery Summary
                  </span>
                  <p className="text-espresso leading-relaxed">
                    {personalizedInsights.condition_recovery_summary}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-cream border border-espresso/15">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-espresso-muted block mb-1">
                    Adherence Impact
                  </span>
                  <p className="text-espresso leading-relaxed">
                    {personalizedInsights.adherence_impact_notes}
                  </p>
                </div>
              </div>

              {personalizedInsights.condition_focused_highlights?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {personalizedInsights.condition_focused_highlights.map((h: any, idx: number) => (
                    <div key={idx} className="p-3 rounded-md bg-cream border border-espresso/15 space-y-1">
                      <div className="font-bold text-terracotta-dark">{h.condition}</div>
                      <p className="text-espresso leading-snug">{h.status_note}</p>
                      {h.relevant_symptoms?.length > 0 && (
                        <div className="text-[11px] text-espresso-muted">
                          Tracked symptoms: {h.relevant_symptoms.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-espresso-muted pt-2 border-t border-espresso/10">
                {personalizedInsights.clinical_disclaimer}
              </p>
            </div>
          ) : (
            <p className="text-xs text-espresso-muted">
              Click &quot;Generate Condition Insights&quot; to analyze recent check-ins and medication adherence specifically for {patient?.full_name || 'this patient'}&apos;s recorded conditions.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
