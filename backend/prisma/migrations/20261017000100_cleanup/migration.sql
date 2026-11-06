-- Уборка: таблица снимков прогресса и отметка «прошёл модерацию» нигде
-- не использовались. Прогресс считается из работ и тренировок на лету.
DROP TABLE IF EXISTS "ProgressSnapshot";
ALTER TABLE "TeacherProfile" DROP COLUMN IF EXISTS "isVerified";
