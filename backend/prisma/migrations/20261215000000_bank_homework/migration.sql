-- Старые работы и варианты продолжают ссылаться на свои задания.
ALTER TABLE "Training" ADD COLUMN "homeworkId" TEXT;
CREATE UNIQUE INDEX "Training_homeworkId_key" ON "Training"("homeworkId");
ALTER TABLE "Training" ADD CONSTRAINT "Training_homeworkId_fkey"
  FOREIGN KEY ("homeworkId") REFERENCES "Homework"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Training" ADD CONSTRAINT "Training_single_parent"
  CHECK ("homeworkId" IS NULL OR "specialWorkId" IS NULL);
ALTER TABLE "TrainingItem" ADD COLUMN "snapshot" JSONB;
CREATE INDEX "BankTask_examCode_number_archivedAt_ownerTeacherId_idx"
  ON "BankTask"("examCode", "number", "archivedAt", "ownerTeacherId");
