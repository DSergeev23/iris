ALTER TYPE "ScenarioActionKind" ADD VALUE 'RESTART';

ALTER TABLE "scenarios" ADD COLUMN "welcome_text" TEXT NOT NULL DEFAULT '';

ALTER TABLE "scenario_steps"
  ADD COLUMN "source_key" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "is_auxiliary" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "is_feedback" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "video_media_id" UUID;

ALTER TABLE "scenario_steps" ADD CONSTRAINT "scenario_steps_video_media_id_fkey"
  FOREIGN KEY ("video_media_id") REFERENCES "media_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "scenario_steps_video_media_id_idx" ON "scenario_steps"("video_media_id");
