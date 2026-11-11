-- A live battle is now a war or a raid on a player's city.
ALTER TABLE "live_battles" ALTER COLUMN "war_id" DROP NOT NULL;
ALTER TABLE "live_battles" ADD COLUMN "march_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "live_battles_march_id_key" ON "live_battles"("march_id");
