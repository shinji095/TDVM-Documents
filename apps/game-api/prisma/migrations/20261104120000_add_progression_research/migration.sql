-- Ages and glory live on the player; research is per city, like buildings.
ALTER TABLE "players" ADD COLUMN "age" TEXT NOT NULL DEFAULT 'SAVAGE';
ALTER TABLE "players" ADD COLUMN "glory" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "player_research" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "tech_code" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_research_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "research_queues" (
    "id" TEXT NOT NULL,
    "city_id" TEXT NOT NULL,
    "tech_code" TEXT NOT NULL,
    "target_level" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "started_at" TIMESTAMP(3) NOT NULL,
    "completes_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "research_queues_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "player_research_city_id_tech_code_key" ON "player_research"("city_id", "tech_code");
CREATE INDEX "research_queues_city_id_status_idx" ON "research_queues"("city_id", "status");

ALTER TABLE "player_research" ADD CONSTRAINT "player_research_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_queues" ADD CONSTRAINT "research_queues_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
