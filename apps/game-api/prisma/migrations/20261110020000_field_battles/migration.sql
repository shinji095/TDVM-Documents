-- A battle the player commands by hand: setup, commands so far and the state they lead to.
CREATE TABLE "field_battles" (
    "id" TEXT NOT NULL,
    "march_id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "setup" JSONB NOT NULL,
    "state" JSONB NOT NULL,
    "log" JSONB NOT NULL DEFAULT '[]',
    "tick" INTEGER NOT NULL DEFAULT 0,
    "outcome" JSONB,
    "opened_at" TIMESTAMP(3) NOT NULL,
    "deadline_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "field_battles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "field_battles_march_id_key" ON "field_battles"("march_id");
CREATE INDEX "field_battles_city_id_status_idx" ON "field_battles"("city_id", "status");

ALTER TABLE "field_battles" ADD CONSTRAINT "field_battles_march_id_fkey" FOREIGN KEY ("march_id") REFERENCES "marches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
