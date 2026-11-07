-- AlterTable
ALTER TABLE "zone_wars" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'ZONE',
ADD COLUMN     "siege_report" JSONB;

-- CreateTable
CREATE TABLE "siege_cities" (
    "code" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "civilization_code" TEXT NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "siege_cities_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "siege_cities_guild_id_idx" ON "siege_cities"("guild_id");

-- AddForeignKey
ALTER TABLE "siege_cities" ADD CONSTRAINT "siege_cities_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

