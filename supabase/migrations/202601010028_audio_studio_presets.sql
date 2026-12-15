-- Migration 0028: Audio Studio Pro (saved mixer presets, EQ preset, master ambient volume)
ALTER TABLE IF EXISTS public.user_audio_preferences
  ADD COLUMN IF NOT EXISTS master_ambient_volume integer NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS eq_preset text NOT NULL DEFAULT 'balanced',
  ADD COLUMN IF NOT EXISTS saved_presets_json jsonb NOT NULL DEFAULT '[]'::jsonb;
