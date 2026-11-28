-- Add slot_index to dose_logs for deterministic slot-based status preservation
ALTER TABLE public.dose_logs
  ADD COLUMN IF NOT EXISTS slot_index INTEGER;

-- Add cached clinical insights + check-in fingerprint to patients
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS cached_insights_json JSONB,
  ADD COLUMN IF NOT EXISTS insights_checkin_fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS insights_generated_at TIMESTAMPTZ;
