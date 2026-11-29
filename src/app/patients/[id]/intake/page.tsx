'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import {
  Camera,
  Mic,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Loader2,
  X,
  FileCheck,
  ShieldAlert,
  Play,
  Square,
  Volume2,
  VideoOff,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatAmPm } from '@/lib/domain/time';
import { MEAL_TIMING_OPTIONS } from '@/lib/domain/schedule';

export default function MultimodalIntakePage() {
  const params = useParams();
  const router = useRouter();
  const patientId = params.id as string;
  const supabase = createClient();

  const [patient, setPatient] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);

  // Intake State — default to 'file' so camera is never activated automatically on mount
  const [activeTab, setActiveTab] = useState<'camera' | 'voice' | 'file'>('file');
  const [capturedFiles, setCapturedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [textNote, setTextNote] = useState('');

  // Live Camera State (ref holds live stream so cleanup never hits a stale closure)
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Live Voice Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  // Gemini Analysis State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<any | null>(null);
  const [editableMedicines, setEditableMedicines] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Load patient context
  useEffect(() => {
    async function fetchPatientData() {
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
    }

    if (patientId) {
      fetchPatientData();
    }
  }, [patientId, router, supabase]);

  // Immediately stop all active camera tracks and clear refs/srcObject
  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // Handle Camera Start only when user actively selects Camera mode
  const startCamera = useCallback(async (isCancelled?: () => boolean) => {
    setCameraError(null);
    stopCamera();
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API is not supported in this browser environment. Please use file upload.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });

      // If user switched tabs, hid tab, or unmounted while waiting for permission, stop immediately
      if ((isCancelled && isCancelled()) || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      cameraStreamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraActive(false);
      setCameraError('Camera access denied or unavailable. You can use standard file upload below.');
    }
  }, [stopCamera]);

  useEffect(() => {
    let cancelled = false;

    if (activeTab === 'camera') {
      startCamera(() => cancelled);
    } else {
      stopCamera();
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelled = true;
        stopCamera();
      }
    };

    const handlePageHide = () => {
      cancelled = true;
      stopCamera();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      stopCamera();
    };
  }, [activeTab, startCamera, stopCamera]);

  // Capture Photo from Live Canvas
  const captureSnapshot = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setCapturedFiles((prev) => [...prev, file]);
        setPreviews((prev) => [...prev, URL.createObjectURL(blob)]);
      },
      'image/jpeg',
      0.85
    );
  };

  // Voice Recording Controls
  const startVoiceRecording = async () => {
    setMicError(null);
    audioChunksRef.current = [];
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicError('Audio recording API is not supported in this browser.');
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
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([audioBlob], `voice-note-${Date.now()}.webm`, { type: 'audio/webm' });
        const audioUrl = URL.createObjectURL(audioBlob);
        setCapturedFiles((prev) => [...prev, file]);
        setPreviews((prev) => [...prev, `audio:${audioUrl}`]);
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((sec) => sec + 1);
      }, 1000);
    } catch (err: any) {
      setMicError('Microphone access denied. You can upload an audio file or type a note.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  // File Upload Handlers
  const handleFileDrop = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    setCapturedFiles((prev) => [...prev, ...files]);

    const newPreviews = files.map((f) => {
      if (f.type.startsWith('image/')) {
        return URL.createObjectURL(f);
      }
      return f.type.startsWith('audio/') ? `audio:${URL.createObjectURL(f)}` : 'file';
    });
    setPreviews((prev) => [...prev, ...newPreviews]);
  };

  const removeFile = (index: number) => {
    const previewToRevoke = previews[index];
    if (previewToRevoke) {
      const url = previewToRevoke.startsWith('audio:') ? previewToRevoke.slice(6) : previewToRevoke;
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
    setCapturedFiles((prev) => prev.filter((_, i) => i !== index));
    setPreviews((prev) => prev.filter((_, i) => i !== index));
  };

  // Run Gemini Multimodal Analysis
  const runGeminiAnalysis = async () => {
    if (capturedFiles.length === 0 && !textNote.trim()) {
      setAnalysisError('Please provide at least one prescription photo, strip photo, voice note, or text description.');
      return;
    }

    setAnalysisError(null);
    setIsAnalyzing(true);
    setAnalysisResult(null);

    try {
      const formData = new FormData();
      formData.append('patient_id', patientId);
      formData.append('text_note', textNote);

      for (const file of capturedFiles) {
        formData.append('files', file);
      }

      const res = await fetch('/api/prescriptions/analyze', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze media');
      }

      setAnalysisResult(data.analysis);
      setEditableMedicines(data.analysis.scheduled_medicines || []);
    } catch (err: any) {
      setAnalysisError(err?.message || 'Error occurred during AI extraction.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Update an extracted medicine field during Human Verification
  const updateMedicineField = (index: number, field: string, value: any) => {
    setEditableMedicines((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  // Save Confirmed Schedule to Supabase
  const handleConfirmAndSave = async () => {
    setSaveError(null);
    setIsSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      // 1. Create Prescription record
      const { data: prescription, error: pErr } = await supabase
        .from('prescriptions')
        .insert({
          patient_id: patientId,
          owner_id: user.id,
          voice_transcript: analysisResult?.voice_transcript || textNote || null,
          ai_summary: analysisResult?.clinical_notes || 'Extracted via CareBridge Multimodal Intake',
          interaction_warnings: analysisResult?.interaction_warnings || [],
        })
        .select()
        .single();

      if (pErr) throw pErr;

      // 2. Insert verified medications
      const medRows = editableMedicines.map((m) => ({
        prescription_id: prescription.id,
        patient_id: patientId,
        owner_id: user.id,
        drug_name: m.drug_name,
        dosage: m.dosage,
        frequency_type: m.frequency_type,
        meal_timing: m.meal_timing,
        scheduled_times: m.scheduled_times || [],
        is_sos: m.is_sos || false,
        strip_match_status: m.strip_match_status || 'NOT_PROVIDED',
        verification_status: m.verification_status || 'VERIFIED',
        verification_reason: m.verification_reason || null,
        is_active: true,
      }));

      const { error: medErr } = await supabase.from('medications').insert(medRows);
      if (medErr) throw medErr;

      setSaveSuccess(true);
      setTimeout(() => {
        router.push(`/patients/${patientId}/schedule`);
        router.refresh();
      }, 1200);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save medication schedule.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream flex flex-col">
      <Navbar currentPatientId={patientId} patients={patients} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 animate-page-in">
        {(analysisError || saveError) && (
          <div role="alert" className="mb-4 rounded-lg border border-terracotta/30 bg-terracotta/10 px-4 py-3 text-sm text-terracotta-dark">
            {analysisError || saveError}
          </div>
        )}
        <div className="mb-5 sm:mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-espresso">
            Multimodal Intake & Verification
          </h1>
          <p className="mt-1 text-sm text-espresso-muted">
            Capture prescription handwriting, medicine strip photos, and spoken voice notes for{' '}
            <span className="font-semibold text-espresso">{patient?.full_name || 'Patient'}</span>.
          </p>
        </div>

        {/* Unified Intake Panel */}
        <div className="bg-sand rounded-xl border border-espresso/15 shadow-sm p-4 sm:p-6 mb-6 sm:mb-8">
          {/* Intake Mode Switcher */}
          <div className="flex overflow-x-auto border-b border-espresso/15 mb-5 sm:mb-6 gap-1 sm:gap-2">
            <button
              onClick={() => setActiveTab('camera')}
              className={`inline-flex items-center px-4 py-2.5 rounded-t-lg text-sm font-semibold transition-colors ${
                activeTab === 'camera'
                  ? 'bg-cream border-t-2 border-terracotta text-terracotta'
                  : 'text-espresso/70 hover:text-espresso'
              }`}
            >
              <Camera className="w-4 h-4 mr-2" aria-hidden="true" />
              <span>Live Camera</span>
            </button>

            <button
              onClick={() => setActiveTab('voice')}
              className={`inline-flex items-center px-4 py-2.5 rounded-t-lg text-sm font-semibold transition-colors ${
                activeTab === 'voice'
                  ? 'bg-cream border-t-2 border-terracotta text-terracotta'
                  : 'text-espresso/70 hover:text-espresso'
              }`}
            >
              <Mic className="w-4 h-4 mr-2" aria-hidden="true" />
              <span>Voice Note</span>
            </button>

            <button
              onClick={() => setActiveTab('file')}
              className={`inline-flex items-center px-4 py-2.5 rounded-t-lg text-sm font-semibold transition-colors ${
                activeTab === 'file'
                  ? 'bg-cream border-t-2 border-terracotta text-terracotta'
                  : 'text-espresso/70 hover:text-espresso'
              }`}
            >
              <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
              <span>Upload Photos / PDFs</span>
            </button>

            <div className="ml-auto flex items-center pb-2 text-xs">
              {cameraActive ? (
                <span className="inline-flex items-center px-2.5 py-1 rounded bg-terracotta/15 text-terracotta-dark font-semibold">
                  <Camera className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  <span>Camera Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-1 rounded bg-cream border border-espresso/15 text-espresso-muted font-medium">
                  <VideoOff className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                  <span>Camera Off</span>
                </span>
              )}
            </div>
          </div>

          {/* Mode 1: Live Camera View */}
          {activeTab === 'camera' && (
            <div className="space-y-4">
              {cameraError ? (
                <div className="p-4 rounded-lg bg-cream border border-espresso/15 text-center">
                  <AlertTriangle className="w-6 h-6 text-amber mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm text-espresso font-semibold mb-1">{cameraError}</p>
                  <label className="inline-flex items-center px-4 py-2 rounded-md bg-terracotta text-cream text-xs font-semibold cursor-pointer hover:bg-terracotta-dark mt-2">
                    <Camera className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    <span>Take Photo on Device</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileDrop}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="w-full max-w-xl aspect-video bg-black rounded-lg overflow-hidden relative shadow-inner">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    {cameraActive ? (
                      <>
                        <button
                          type="button"
                          onClick={captureSnapshot}
                          className="inline-flex items-center px-5 py-2.5 rounded-md bg-terracotta text-cream font-semibold text-sm hover:bg-terracotta-dark shadow-xs transition-colors"
                        >
                          <Camera className="w-4 h-4 mr-2" aria-hidden="true" />
                          <span>Capture Snapshot</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="inline-flex items-center px-4 py-2.5 rounded-md bg-espresso text-cream text-sm font-semibold hover:opacity-90 transition-opacity"
                        >
                          <VideoOff className="w-4 h-4 mr-2" aria-hidden="true" />
                          <span>Stop Camera</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="inline-flex items-center px-5 py-2.5 rounded-md bg-terracotta text-cream font-semibold text-sm hover:bg-terracotta-dark shadow-xs transition-colors"
                      >
                        <Camera className="w-4 h-4 mr-2" aria-hidden="true" />
                        <span>Start Camera</span>
                      </button>
                    )}

                    <label className="inline-flex items-center px-4 py-2.5 rounded-md bg-cream border border-espresso/20 text-espresso text-sm font-semibold cursor-pointer hover:bg-espresso/5 transition-colors">
                      <span>Device Camera Fallback</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileDrop}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode 2: Live Voice Recording */}
          {activeTab === 'voice' && (
            <div className="p-8 bg-cream rounded-lg border border-espresso/15 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-sand flex items-center justify-center text-espresso">
                <Mic
                  className={`w-8 h-8 ${isRecording ? 'text-terracotta animate-pulse' : 'text-espresso/60'}`}
                  aria-hidden="true"
                />
              </div>

              {micError && (
                <p className="text-xs text-terracotta font-semibold">{micError}</p>
              )}

              <div>
                <p className="text-sm font-bold text-espresso">
                  {isRecording ? 'Listening & Recording...' : 'Voice Prescription / Symptom Memo'}
                </p>
                <p className="text-xs text-espresso-muted mt-1">
                  Speaks dosages, frequency, or symptoms in English, Hindi, or mixed speech.
                </p>
              </div>

              {isRecording && (
                <div className="inline-block px-3 py-1 rounded-md bg-sand border border-terracotta text-terracotta font-mono font-bold text-lg">
                  {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
                  {String(recordingSeconds % 60).padStart(2, '0')}
                </div>
              )}

              <div className="flex justify-center space-x-3">
                {!isRecording ? (
                  <button
                    onClick={startVoiceRecording}
                    className="inline-flex items-center px-5 py-2.5 rounded-md bg-terracotta text-cream font-semibold text-sm hover:bg-terracotta-dark shadow-xs"
                  >
                    <Play className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    <span>Start Recording</span>
                  </button>
                ) : (
                  <button
                    onClick={stopVoiceRecording}
                    className="inline-flex items-center px-5 py-2.5 rounded-md bg-espresso text-cream font-semibold text-sm hover:bg-espresso/90 shadow-xs"
                  >
                    <Square className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    <span>Stop & Attach Recording</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mode 3: File Upload */}
          {activeTab === 'file' && (
            <div className="border-2 border-dashed border-espresso/20 rounded-lg p-8 bg-cream text-center space-y-3">
              <Upload className="w-10 h-10 text-espresso/40 mx-auto" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-espresso">
                  Drag and drop prescription photos, pill strip images, or audio clips
                </p>
                <p className="text-xs text-espresso-muted mt-1">
                  Supported formats: JPG, PNG, WEBP, PDF, WEBM, MP3, WAV (Max 15MB)
                </p>
              </div>
              <label className="inline-flex items-center px-4 py-2 rounded-md bg-terracotta text-cream text-xs font-semibold cursor-pointer hover:bg-terracotta-dark shadow-xs">
                <span>Select Files from Device</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf,audio/*"
                  onChange={handleFileDrop}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Staged Media Clips & Note Input */}
          <div className="mt-6 pt-6 border-t border-espresso/15">
            <h3 className="text-xs font-bold uppercase tracking-wider text-espresso/80 mb-3">
              Attached Media Clips ({capturedFiles.length})
            </h3>

            {capturedFiles.length === 0 ? (
              <p className="text-xs text-espresso-muted italic">
                No photos or audio attached yet. Take a snapshot, record a voice note, or upload files above.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                {capturedFiles.map((file, idx) => {
                  const previewVal = previews[idx] || '';
                  const isAudio = previewVal.startsWith('audio:') || previewVal === 'audio';
                  const audioSrc = previewVal.startsWith('audio:') ? previewVal.slice(6) : '';
                  const isFile = previewVal === 'file';

                  return (
                    <div
                      key={idx}
                      className="relative group rounded-md bg-cream border border-espresso/15 overflow-hidden p-2.5 flex flex-col justify-between gap-2"
                    >
                      {isAudio ? (
                        <div className="flex flex-col gap-2 text-espresso pr-6">
                          <div className="flex items-center space-x-2">
                            <Volume2 className="w-4 h-4 text-terracotta shrink-0" aria-hidden="true" />
                            <span className="text-xs font-semibold truncate">{file.name || 'Audio Memo'}</span>
                          </div>
                          {audioSrc && (
                            <audio
                              controls
                              src={audioSrc}
                              className="w-full h-8"
                              aria-label={`Preview audio ${file.name || idx + 1}`}
                            />
                          )}
                        </div>
                      ) : isFile ? (
                        <div className="flex items-center space-x-2 text-espresso py-3 pr-6">
                          <FileCheck className="w-6 h-6 text-espresso/60 shrink-0" aria-hidden="true" />
                          <span className="text-xs font-medium truncate">{file.name}</span>
                        </div>
                      ) : (
                        <div className="w-full aspect-video bg-sand rounded overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={previewVal}
                            alt={`Attachment ${idx + 1}`}
                            className="w-full h-full object-contain rounded"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-espresso text-cream flex items-center justify-center opacity-85 hover:opacity-100 transition-opacity"
                        aria-label="Remove attached file"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Optional Context Note */}
            <div className="mt-4">
              <label htmlFor="intake-note" className="block text-xs font-semibold text-espresso">
                Additional Notes or Special Instructions (Optional)
              </label>
              <textarea
                id="intake-note"
                rows={2}
                value={textNote}
                onChange={(e) => setTextNote(e.target.value)}
                placeholder="e.g. Doctor said take Glimepiride before breakfast, Metformin after meals."
                className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso focus:ring-2 focus:ring-terracotta focus:outline-none"
              />
            </div>

            {/* Run Analysis Action Button */}
            <div className="mt-6 flex justify-end">
              <button
                onClick={runGeminiAnalysis}
                disabled={isAnalyzing || (capturedFiles.length === 0 && !textNote.trim())}
                className="inline-flex items-center px-6 py-2.5 rounded-md bg-terracotta text-cream font-semibold text-sm hover:bg-terracotta-dark shadow-xs transition-colors disabled:opacity-60"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                    <span>Analyzing with Gemini...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
                    <span>Extract & Verify Schedule</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Verification & Schedule Review Table */}
        {analysisResult && (
          <div className="bg-sand rounded-xl border border-espresso/15 shadow-sm p-4 sm:p-6 space-y-6 animate-reveal">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-espresso/15 gap-2">
              <div>
                <h2 className="text-xl font-bold text-espresso">
                  Extracted Medications & Routine Schedule
                </h2>
                <p className="text-xs text-espresso-muted">
                  Verify your captured image/audio alongside extracted drugs, dosages, and reminder times before activating alarms.
                </p>
              </div>

              {analysisResult.medicines.some((m: any) => m.verification_status === 'NEEDS_REVIEW') && (
                <div className="inline-flex items-center px-3 py-1 rounded-md bg-amber/20 border border-amber text-espresso font-semibold text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-dark mr-1.5" aria-hidden="true" />
                  <span>Items Flagged for Review</span>
                </div>
              )}
            </div>

            {/* Source Media & Audio Verification Preview alongside Transcription */}
            {capturedFiles.length > 0 && (
              <div className="p-3.5 rounded-lg bg-cream border border-espresso/15 space-y-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-espresso block">
                  Source Media &amp; Audio Preview (Verify Before Logging)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {capturedFiles.map((file, idx) => {
                    const previewVal = previews[idx] || '';
                    const isAudio = previewVal.startsWith('audio:') || previewVal === 'audio';
                    const audioSrc = previewVal.startsWith('audio:') ? previewVal.slice(6) : '';
                    const isFile = previewVal === 'file';

                    if (isAudio) {
                      return (
                        <div key={idx} className="p-2.5 rounded bg-sand border border-espresso/15 space-y-1.5">
                          <div className="flex items-center space-x-1.5 text-xs font-semibold text-espresso">
                            <Volume2 className="w-3.5 h-3.5 text-terracotta shrink-0" aria-hidden="true" />
                            <span className="truncate">{file.name || 'Recorded Audio'}</span>
                          </div>
                          {audioSrc && (
                            <audio controls src={audioSrc} className="w-full h-8" />
                          )}
                        </div>
                      );
                    }
                    if (isFile) {
                      return (
                        <div key={idx} className="p-2.5 rounded bg-sand border border-espresso/15 flex items-center space-x-2 text-xs text-espresso">
                          <FileCheck className="w-4 h-4 text-espresso/70 shrink-0" aria-hidden="true" />
                          <span className="truncate font-medium">{file.name}</span>
                        </div>
                      );
                    }
                    return (
                      <div key={idx} className="rounded bg-sand border border-espresso/15 overflow-hidden aspect-video">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewVal}
                          alt={`Captured prescription preview ${idx + 1}`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Voice Transcription & Clinical Notes */}
            {(analysisResult.voice_transcript || analysisResult.clinical_notes) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysisResult.voice_transcript && (
                  <div className="p-3 bg-cream rounded-md border border-espresso/15">
                    <span className="text-xs font-bold text-espresso block mb-1">
                      Voice Transcription:
                    </span>
                    <p className="text-xs text-espresso-muted leading-relaxed">
                      &quot;{analysisResult.voice_transcript}&quot;
                    </p>
                  </div>
                )}

                {analysisResult.clinical_notes && (
                  <div className="p-3 bg-cream rounded-md border border-espresso/15">
                    <span className="text-xs font-bold text-espresso block mb-1">
                      Clinical Observations:
                    </span>
                    <p className="text-xs text-espresso-muted leading-relaxed">
                      {analysisResult.clinical_notes}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Interaction Warnings */}
            {analysisResult.interaction_warnings && analysisResult.interaction_warnings.length > 0 && (
              <div className="p-3 rounded-md bg-amber/15 border border-amber/40 space-y-1">
                <div className="flex items-center space-x-1.5 text-xs font-bold text-espresso">
                  <ShieldAlert className="w-4 h-4 text-amber-dark" aria-hidden="true" />
                  <span>Clinical Interaction & Safety Notes:</span>
                </div>
                <ul className="list-disc list-inside text-xs text-espresso space-y-0.5">
                  {analysisResult.interaction_warnings.map((warn: string, i: number) => (
                    <li key={i}>{warn}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Editable Medications Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-espresso/20 text-xs font-bold text-espresso uppercase bg-sand-dark">
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Medication Name</th>
                    <th className="py-2.5 px-3">Dosage</th>
                    <th className="py-2.5 px-3">Frequency</th>
                    <th className="py-2.5 px-3">Meal Timing</th>
                    <th className="py-2.5 px-3">Calculated Times</th>
                  </tr>
                </thead>
                <tbody className="text-xs">
                  {editableMedicines.map((med, index) => {
                    const isReview = med.verification_status === 'NEEDS_REVIEW';
                    const hasReason = isReview && Boolean(med.verification_reason);
                    return (
                      <React.Fragment key={index}>
                        <tr
                          className={`transition-colors ${
                            hasReason ? '' : 'border-b border-espresso/10'
                          } ${
                            isReview ? 'bg-amber/10 border-l-4 border-l-amber' : 'bg-cream'
                          }`}
                        >
                          <td className="py-3 px-3 whitespace-nowrap align-middle">
                            {isReview ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-amber text-espresso">
                                <AlertTriangle className="w-3 h-3 mr-1 shrink-0" aria-hidden="true" />
                                <span>Needs Review</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-700 shrink-0" aria-hidden="true" />
                                <span>Verified</span>
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 align-middle min-w-[150px]">
                            <input
                              type="text"
                              value={med.drug_name || ''}
                              onChange={(e) => updateMedicineField(index, 'drug_name', e.target.value)}
                              className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded font-semibold text-espresso focus:ring-1 focus:ring-terracotta"
                            />
                          </td>

                          <td className="py-3 px-3 align-middle min-w-[110px]">
                            <input
                              type="text"
                              value={med.dosage || ''}
                              onChange={(e) => updateMedicineField(index, 'dosage', e.target.value)}
                              placeholder="e.g. 500mg"
                              className="w-full px-2 py-1 bg-cream border border-espresso/20 rounded text-espresso focus:ring-1 focus:ring-terracotta"
                            />
                          </td>

                          <td className="py-3 px-3 align-middle">
                            <select
                              value={med.frequency_type}
                              onChange={(e) => updateMedicineField(index, 'frequency_type', e.target.value)}
                              className="px-2 py-1 bg-cream border border-espresso/20 rounded text-espresso focus:ring-1 focus:ring-terracotta"
                            >
                              <option value="once_daily">Once Daily</option>
                              <option value="twice_daily">Twice Daily</option>
                              <option value="thrice_daily">Thrice Daily</option>
                              <option value="four_times_daily">4 Times Daily</option>
                              <option value="as_needed_sos">As Needed (SOS)</option>
                            </select>
                          </td>

                          <td className="py-3 px-3 align-middle">
                            <select
                              value={med.meal_timing}
                              onChange={(e) => updateMedicineField(index, 'meal_timing', e.target.value)}
                              className="px-2 py-1 bg-cream border border-espresso/20 rounded text-espresso focus:ring-1 focus:ring-terracotta"
                            >
                              {MEAL_TIMING_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                              {!MEAL_TIMING_OPTIONS.some((o) => o.value === med.meal_timing) && (
                                <option value={med.meal_timing}>{med.meal_timing?.replace(/_/g, ' ')}</option>
                              )}
                            </select>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap align-middle font-mono text-espresso font-semibold">
                            {med.is_sos || med.frequency_type === 'as_needed_sos' ? (
                              <span className="text-espresso-muted italic">SOS (No fixed alarm)</span>
                            ) : (
                              med.scheduled_times?.map(formatAmPm).join(', ') || 'No slots'
                            )}
                          </td>
                        </tr>

                        {hasReason && (
                          <tr className="bg-amber/10 border-l-4 border-l-amber border-b border-espresso/10">
                            <td colSpan={6} className="px-3 pb-3 pt-0 whitespace-normal">
                              <p className="text-[11px] text-espresso-muted leading-relaxed">
                                <span className="font-semibold text-espresso">Review Note: </span>
                                {med.verification_reason}
                              </p>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Save & Confirm Action */}
            <div className="pt-4 border-t border-espresso/15 flex items-center justify-between">
              <span className="text-xs text-espresso-muted">
                Confirming persists the verified schedule to PostgreSQL and enables dose alarms.
              </span>

              <button
                onClick={handleConfirmAndSave}
                disabled={isSaving || saveSuccess}
                className="inline-flex items-center px-6 py-2.5 rounded-md bg-terracotta text-cream font-bold text-sm hover:bg-terracotta-dark shadow-xs transition-colors disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                    <span>Activating Schedule...</span>
                  </>
                ) : saveSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 mr-2 text-cream" aria-hidden="true" />
                    <span>Schedule Activated!</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 mr-2" aria-hidden="true" />
                    <span>Confirm & Activate Schedule</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
