-- AlterTable
ALTER TABLE "cities" ADD COLUMN     "world_x" INTEGER,
ADD COLUMN     "world_y" INTEGER;

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "marches" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "npc_enemy_id" TEXT NOT NULL,
    "units" JSONB NOT NULL,
    "food_spent" INTEGER NOT NULL,
    "from_x" INTEGER NOT NULL,
    "from_y" INTEGER NOT NULL,
    "to_x" INTEGER NOT NULL,
    "to_y" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'MARCHING',
    "departed_at" TIMESTAMP(3) NOT NULL,
    "arrives_at" TIMESTAMP(3) NOT NULL,
    "returns_at" TIMESTAMP(3),
    "survivors" JSONB,
    "report" JSONB,
    "report_seen" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marches_city_id_status_idx" ON "marches"("city_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cities_world_x_world_y_key" ON "cities"("world_x", "world_y");

-- AddForeignKey
ALTER TABLE "marches" ADD CONSTRAINT "marches_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

