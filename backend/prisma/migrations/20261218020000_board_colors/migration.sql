ALTER TABLE "Board"
  ADD COLUMN "backgroundColor" TEXT CHECK ("backgroundColor" ~ '^#[0-9a-fA-F]{6}$'),
  ADD COLUMN "gridColor" TEXT CHECK ("gridColor" ~ '^#[0-9a-fA-F]{6}$'),
  ADD COLUMN "gridOpacity" INTEGER NOT NULL DEFAULT 21 CHECK ("gridOpacity" BETWEEN 0 AND 100);
