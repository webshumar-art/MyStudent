-- ============================================================
-- Migration 0040: MyStudent Quiz Arena Competitive Engine & Nicknames
-- Idempotent / additive migration for custom match nicknames.
-- ============================================================

ALTER TABLE public.qa_room_players
  ADD COLUMN IF NOT EXISTS custom_nickname text;
