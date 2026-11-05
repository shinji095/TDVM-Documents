-- AlterTable
ALTER TABLE "marches" ADD COLUMN     "outpost_id" TEXT,
ADD COLUMN     "war_side" TEXT,
ADD COLUMN     "zone_war_id" TEXT;

-- CreateTable
CREATE TABLE "guilds" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "civilization_code" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "treasury" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guilds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guild_members" (
    "id" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "contribution" INTEGER NOT NULL DEFAULT 0,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guild_events" (
    "id" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zones" (
    "code" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "civilization_code" TEXT NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "zones_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "zone_wars" (
    "id" TEXT NOT NULL,
    "zone_code" TEXT NOT NULL,
    "attacker_guild_id" TEXT NOT NULL,
    "attacker_civ" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DECLARED',
    "active_key" TEXT,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "result" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "zone_wars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outposts" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "zone_code" TEXT NOT NULL,
    "loyalty" INTEGER NOT NULL DEFAULT 100,
    "garrison" JSONB NOT NULL DEFAULT '{}',
    "collected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attacked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outposts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guilds_name_key" ON "guilds"("name");

-- CreateIndex
CREATE UNIQUE INDEX "guild_members_player_id_key" ON "guild_members"("player_id");

-- CreateIndex
CREATE INDEX "guild_members_guild_id_idx" ON "guild_members"("guild_id");

-- CreateIndex
CREATE INDEX "guild_events_guild_id_created_at_idx" ON "guild_events"("guild_id", "created_at");

-- CreateIndex
CREATE INDEX "zones_guild_id_idx" ON "zones"("guild_id");

-- CreateIndex
CREATE UNIQUE INDEX "zone_wars_active_key_key" ON "zone_wars"("active_key");

-- CreateIndex
CREATE INDEX "zone_wars_status_starts_at_idx" ON "zone_wars"("status", "starts_at");

-- CreateIndex
CREATE INDEX "zone_wars_attacker_guild_id_created_at_idx" ON "zone_wars"("attacker_guild_id", "created_at");

-- CreateIndex
CREATE INDEX "outposts_city_id_idx" ON "outposts"("city_id");

-- CreateIndex
CREATE UNIQUE INDEX "outposts_x_y_key" ON "outposts"("x", "y");

-- AddForeignKey
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_events" ADD CONSTRAINT "guild_events_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zones" ADD CONSTRAINT "zones_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zone_wars" ADD CONSTRAINT "zone_wars_attacker_guild_id_fkey" FOREIGN KEY ("attacker_guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outposts" ADD CONSTRAINT "outposts_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

