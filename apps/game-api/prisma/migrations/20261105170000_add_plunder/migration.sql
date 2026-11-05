-- AlterTable
ALTER TABLE "marches" ADD COLUMN     "defender_report" JSONB,
ADD COLUMN     "defender_seen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'NPC',
ADD COLUMN     "loot" JSONB,
ADD COLUMN     "target_city_id" TEXT,
ADD COLUMN     "target_name" TEXT,
ALTER COLUMN "npc_enemy_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "marches_target_city_id_status_idx" ON "marches"("target_city_id", "status");

