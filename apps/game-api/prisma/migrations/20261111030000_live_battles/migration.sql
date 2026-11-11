-- CreateTable
CREATE TABLE "live_battles" (
    "id" TEXT NOT NULL,
    "war_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "setup" JSONB NOT NULL,
    "state" JSONB NOT NULL,
    "log" JSONB NOT NULL DEFAULT '[]',
    "tick" INTEGER NOT NULL DEFAULT 0,
    "outcome" JSONB,
    "opened_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "live_battles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "live_battles_war_id_key" ON "live_battles"("war_id");

-- CreateIndex
CREATE INDEX "live_battles_status_idx" ON "live_battles"("status");

-- AddForeignKey
ALTER TABLE "live_battles" ADD CONSTRAINT "live_battles_war_id_fkey" FOREIGN KEY ("war_id") REFERENCES "zone_wars"("id") ON DELETE CASCADE ON UPDATE CASCADE;
