BEGIN;
ALTER TABLE "Lesson" ADD COLUMN "autoClose" BOOLEAN NOT NULL DEFAULT true,
                     ADD COLUMN "autoCompletedAt" TIMESTAMP(3);
-- Не выставляем новые счета задним числом при обновлении существующей школы.
UPDATE "Lesson" SET "autoClose" = false
WHERE "status" = 'SCHEDULED' AND "endAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
CREATE INDEX "Lesson_status_endAt_idx" ON "Lesson"("status", "endAt");
COMMIT;
