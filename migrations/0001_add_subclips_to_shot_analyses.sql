-- Add sub_clips column to shot_analyses table
-- This stores per-shot sub-clip ranges with per-segment speed factors.
-- Applied via drizzle-kit push.
ALTER TABLE "shot_analyses" ADD COLUMN IF NOT EXISTS "sub_clips" jsonb;
