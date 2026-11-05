-- AlterTable
ALTER TABLE "players" ADD COLUMN     "territory" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "agents" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "exp" INTEGER NOT NULL DEFAULT 0,
    "unspent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "offer_key" TEXT,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "cargo" JSONB NOT NULL DEFAULT '[]',
    "location" TEXT,
    "to_place" TEXT,
    "from_x" INTEGER,
    "from_y" INTEGER,
    "departed_at" TIMESTAMP(3),
    "arrives_at" TIMESTAMP(3),
    "temple_id" TEXT,
    "defame_id" TEXT,
    "busy_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "temples" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "is_home" BOOLEAN NOT NULL DEFAULT false,
    "spirit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "worship_type" TEXT,
    "worship_until" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "defamed_by" TEXT,
    "defamed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "temples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_records" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "target_city_id" TEXT NOT NULL,
    "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agents_city_id_idx" ON "agents"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_city_id_offer_key_key" ON "agents"("city_id", "offer_key");

-- CreateIndex
CREATE INDEX "temples_city_id_idx" ON "temples"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "temples_x_y_key" ON "temples"("x", "y");

-- CreateIndex
CREATE INDEX "tax_records_city_id_target_city_id_collected_at_idx" ON "tax_records"("city_id", "target_city_id", "collected_at");

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "temples" ADD CONSTRAINT "temples_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

