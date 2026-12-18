ALTER TABLE "Board"
  ADD COLUMN "paper" TEXT NOT NULL DEFAULT 'plain',
  ADD COLUMN "paperRevision" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "Board_paper_check" CHECK ("paper" IN ('plain','grid','large','ruled'));
