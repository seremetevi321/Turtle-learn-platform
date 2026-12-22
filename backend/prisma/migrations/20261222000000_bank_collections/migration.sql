-- CreateEnum
CREATE TYPE "CollectionState" AS ENUM ('PRIVATE', 'REVIEW', 'REJECTED', 'SHARED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "BankTask" ADD COLUMN     "blockKey" TEXT,
ADD COLUMN     "bookNumber" TEXT,
ADD COLUMN     "collectionId" TEXT,
ADD COLUMN     "difficulty" TEXT,
ADD COLUMN     "fingerprint" TEXT,
ADD COLUMN     "hint" TEXT,
ADD COLUMN     "page" TEXT,
ADD COLUMN     "shape" TEXT,
ADD COLUMN     "subtopic" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "year" INTEGER;

-- CreateTable
CREATE TABLE "BankCollection" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authorId" TEXT,
    "state" "CollectionState" NOT NULL DEFAULT 'PRIVATE',
    "note" TEXT,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankCollection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BankCollection_authorId_createdAt_idx" ON "BankCollection"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "BankCollection_state_createdAt_idx" ON "BankCollection"("state", "createdAt");

-- CreateIndex
CREATE INDEX "BankTask_collectionId_examCode_number_idx" ON "BankTask"("collectionId", "examCode", "number");

-- CreateIndex
CREATE INDEX "BankTask_fingerprint_idx" ON "BankTask"("fingerprint");

-- CreateIndex
CREATE INDEX "BankTask_shape_idx" ON "BankTask"("shape");

-- CreateIndex
CREATE INDEX "Training_studentId_examCode_submittedAt_idx" ON "Training"("studentId", "examCode", "submittedAt");

-- AddForeignKey
ALTER TABLE "BankCollection" ADD CONSTRAINT "BankCollection_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "TeacherProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTask" ADD CONSTRAINT "BankTask_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "BankCollection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

