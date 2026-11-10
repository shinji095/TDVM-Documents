-- Portraits follow a stored gender instead of a hash of the name.
ALTER TABLE "heroes" ADD COLUMN "gender" TEXT NOT NULL DEFAULT 'MALE';
ALTER TABLE "agents" ADD COLUMN "gender" TEXT NOT NULL DEFAULT 'MALE';

-- Main heroes keep the commander portrait they already show; the two women in the old name list keep their gender.
UPDATE "heroes" SET "gender" = 'FEMALE' WHERE "is_main" OR "name" IN ('Merneith', 'Hatshepsut');
UPDATE "agents" SET "gender" = 'FEMALE' WHERE "name" IN ('Merneith', 'Hatshepsut');
