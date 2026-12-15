-- Migration 0012: Add teacher and classroom to subjects
ALTER TABLE "public"."subjects"
  ADD COLUMN IF NOT EXISTS "teacher" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "classroom" text NOT NULL DEFAULT '';
