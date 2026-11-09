-- The Region: mines stand on plots in the land around the city, not inside it.
ALTER TABLE "buildings" ADD COLUMN "area" TEXT NOT NULL DEFAULT 'CITY';

-- Existing mines move out to the first free plots of their kind, keeping their level. The plots
-- match region.deposits in docs/GAME_CONFIG.*.json.
WITH plots(building_code, slot, x, y) AS (
  VALUES
    ('SAWMILL', 1, 3, 4), ('SAWMILL', 2, 5, 2), ('SAWMILL', 3, 2, 7), ('SAWMILL', 4, 6, 5), ('SAWMILL', 5, 4, 10),
    ('QUARRY', 1, 18, 3), ('QUARRY', 2, 20, 5), ('QUARRY', 3, 17, 6), ('QUARRY', 4, 21, 8), ('QUARRY', 5, 19, 10),
    ('FARM', 1, 3, 14), ('FARM', 2, 5, 17), ('FARM', 3, 2, 19), ('FARM', 4, 6, 13), ('FARM', 5, 4, 21),
    ('GOLD_MINE', 1, 18, 17), ('GOLD_MINE', 2, 20, 15), ('GOLD_MINE', 3, 17, 20), ('GOLD_MINE', 4, 21, 19), ('GOLD_MINE', 5, 19, 13)
),
mines AS (
  SELECT "id", "building_code",
         ROW_NUMBER() OVER (PARTITION BY "city_id", "building_code" ORDER BY "created_at", "id") AS slot
  FROM "buildings"
  WHERE "building_code" IN ('SAWMILL', 'QUARRY', 'FARM', 'GOLD_MINE')
),
moved AS (
  UPDATE "buildings" AS b
  SET "area" = 'REGION', "grid_x" = plots.x, "grid_y" = plots.y
  FROM mines JOIN plots ON plots.building_code = mines.building_code AND plots.slot = mines.slot
  WHERE b."id" = mines."id"
  RETURNING b."id", b."grid_x", b."grid_y"
)
UPDATE "construction_queues" AS q
SET "grid_x" = moved."grid_x", "grid_y" = moved."grid_y"
FROM moved
WHERE q."building_id" = moved."id";

CREATE INDEX "buildings_city_id_area_idx" ON "buildings"("city_id", "area");
