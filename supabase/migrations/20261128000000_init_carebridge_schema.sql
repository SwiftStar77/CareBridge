-- CareBridge Initial Schema & Row-Level Security (RLS)

-- 1. Profiles Table (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- Auto-create profile trigger on auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (
    new.id,
    COALESCE(new.raw_user_meta_data->>'full_name', new.email)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Patients Table
CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  age INTEGER,
  blood_group TEXT,
  allergies TEXT[] NOT NULL DEFAULT '{}',
  conditions TEXT[] NOT NULL DEFAULT '{}',
  emergency_contact TEXT,
  breakfast_time TEXT NOT NULL DEFAULT '08:30',
  lunch_time TEXT NOT NULL DEFAULT '13:30',
  dinner_time TEXT NOT NULL DEFAULT '20:30',
  bedtime_time TEXT NOT NULL DEFAULT '22:30',
  pillbox_device_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view own patients"
  ON public.patients FOR SELECT
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert own patients"
  ON public.patients FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update own patients"
  ON public.patients FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete own patients"
  ON public.patients FOR DELETE
  USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_patients_owner_id ON public.patients(owner_id);
CREATE INDEX IF NOT EXISTS idx_patients_pillbox ON public.patients(pillbox_device_id) WHERE pillbox_device_id IS NOT NULL;

-- 3. Prescriptions Table
CREATE TABLE IF NOT EXISTS public.prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  voice_transcript TEXT,
  ai_summary TEXT,
  interaction_warnings TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view own prescriptions"
  ON public.prescriptions FOR SELECT
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert own prescriptions"
  ON public.prescriptions FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update own prescriptions"
  ON public.prescriptions FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete own prescriptions"
  ON public.prescriptions FOR DELETE
  USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_prescriptions_patient_id ON public.prescriptions(patient_id);
CREATE INDEX IF NOT EXISTS idx_prescriptions_owner_id ON public.prescriptions(owner_id);

-- 4. Medications Table
CREATE TABLE IF NOT EXISTS public.medications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  drug_name TEXT NOT NULL,
  dosage TEXT,
  frequency_type TEXT NOT NULL DEFAULT 'once_daily',
  meal_timing TEXT NOT NULL DEFAULT 'after_meal',
  scheduled_times TEXT[] NOT NULL DEFAULT '{}',
  is_sos BOOLEAN NOT NULL DEFAULT false,
  strip_match_status TEXT NOT NULL DEFAULT 'NOT_PROVIDED',
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED',
  verification_reason TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.medications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view own medications"
  ON public.medications FOR SELECT
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert own medications"
  ON public.medications FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update own medications"
  ON public.medications FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete own medications"
  ON public.medications FOR DELETE
  USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_medications_patient_id ON public.medications(patient_id);
CREATE INDEX IF NOT EXISTS idx_medications_owner_id ON public.medications(owner_id);
CREATE INDEX IF NOT EXISTS idx_medications_active ON public.medications(patient_id, is_active);

-- 5. Dose Logs Table
CREATE TABLE IF NOT EXISTS public.dose_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medication_id UUID NOT NULL REFERENCES public.medications(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  actioned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  status TEXT NOT NULL CHECK (status IN ('TAKEN', 'SNOOZED', 'MISSED')),
  source TEXT NOT NULL DEFAULT 'WEB_APP' CHECK (source IN ('WEB_APP', 'PILLBOX_API')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.dose_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view own dose logs"
  ON public.dose_logs FOR SELECT
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert own dose logs"
  ON public.dose_logs FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update own dose logs"
  ON public.dose_logs FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete own dose logs"
  ON public.dose_logs FOR DELETE
  USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_dose_logs_patient_sched ON public.dose_logs(patient_id, scheduled_for DESC);
CREATE INDEX IF NOT EXISTS idx_dose_logs_med_id ON public.dose_logs(medication_id);

-- 6. Condition Check-ins Table
CREATE TABLE IF NOT EXISTS public.condition_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checkin_date DATE NOT NULL DEFAULT CURRENT_DATE,
  severity_score INTEGER NOT NULL CHECK (severity_score >= 1 AND severity_score <= 10),
  energy_score INTEGER NOT NULL CHECK (energy_score >= 1 AND energy_score <= 10),
  vitals_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  voice_transcript TEXT,
  ai_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.condition_checkins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can view own checkins"
  ON public.condition_checkins FOR SELECT
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert own checkins"
  ON public.condition_checkins FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update own checkins"
  ON public.condition_checkins FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete own checkins"
  ON public.condition_checkins FOR DELETE
  USING (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS idx_checkins_patient_date ON public.condition_checkins(patient_id, checkin_date DESC);
