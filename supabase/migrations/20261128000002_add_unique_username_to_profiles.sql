-- CareBridge Migration 3:
-- Add unique case-insensitive username to public.profiles and update handle_new_user trigger

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT;

-- Backfill existing profiles without a username using a deterministic valid fallback
UPDATE public.profiles
SET username = 'user_' || replace(substr(id::text, 1, 12), '-', '')
WHERE username IS NULL OR btrim(username) = '';

ALTER TABLE public.profiles
  ALTER COLUMN username SET NOT NULL;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_username_format_chk;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format_chk
  CHECK (username ~ '^[A-Za-z0-9_]{3,24}$');

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_idx
  ON public.profiles (lower(username));

-- Update handle_new_user trigger to persist username and full_name from auth.users metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_full_name TEXT;
BEGIN
  v_username := NULLIF(btrim(COALESCE(new.raw_user_meta_data->>'username', '')), '');
  IF v_username IS NULL OR v_username !~ '^[A-Za-z0-9_]{3,24}$' THEN
    v_username := 'user_' || replace(substr(new.id::text, 1, 12), '-', '');
  END IF;

  v_full_name := NULLIF(btrim(COALESCE(new.raw_user_meta_data->>'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := v_username;
  END IF;

  INSERT INTO public.profiles (id, full_name, username)
  VALUES (new.id, v_full_name, v_username)
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(NULLIF(btrim(public.profiles.full_name), ''), EXCLUDED.full_name),
        username = COALESCE(NULLIF(btrim(public.profiles.username), ''), EXCLUDED.username);

  RETURN new;
END;
$$;
