-- AlterTable
ALTER TABLE "marches" ADD COLUMN     "hero_ids" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "heroes" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "level" INTEGER NOT NULL DEFAULT 1,
    "exp" INTEGER NOT NULL DEFAULT 0,
    "power" INTEGER NOT NULL,
    "command" INTEGER NOT NULL,
    "physique" INTEGER NOT NULL,
    "intelligence" INTEGER NOT NULL,
    "unspent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "equipment" JSONB NOT NULL DEFAULT '{}',
    "march_id" TEXT,
    "wounded_until" TIMESTAMP(3),
    "lair_ready_at" TIMESTAMP(3),
    "offer_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "heroes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "heroes_city_id_idx" ON "heroes"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "heroes_city_id_offer_key_key" ON "heroes"("city_id", "offer_key");

-- AddForeignKey
ALTER TABLE "heroes" ADD CONSTRAINT "heroes_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

