-- Store each patient's IANA timezone so schedules and calendar exports
-- are independent of the caregiver's browser or device timezone.
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC';

COMMENT ON COLUMN public.patients.timezone IS
  'IANA timezone identifier used for patient-local medication schedules and calendar exports.';
