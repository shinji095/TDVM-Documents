-- One piece of defences per tile, so two clicks at once can't stack them. Partial because older
-- cities may hold ordinary buildings that share a tile, and those shouldn't block this.
CREATE UNIQUE INDEX "buildings_defense_tile_key" ON "buildings"("city_id", "grid_x", "grid_y")
WHERE "building_code" IN ('WALL', 'WATCH_TOWER', 'GATE');
