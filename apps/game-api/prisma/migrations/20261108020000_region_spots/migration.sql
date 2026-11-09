CREATE TABLE "region_spots" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "city_id" TEXT NOT NULL REFERENCES "cities"("id") ON DELETE CASCADE,
  "key" TEXT NOT NULL,
  "x" INTEGER NOT NULL,
  "y" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "region_spots_city_id_key_key" ON "region_spots"("city_id", "key");
CREATE UNIQUE INDEX "region_spots_x_y_key" ON "region_spots"("x", "y");

-- Serialize world placement across tables, including writers outside the API.
-- Existing cities and home temples may overlap each other; Region spots may not.
CREATE FUNCTION guard_region_world_tile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE px integer; py integer;
BEGIN
  PERFORM pg_advisory_xact_lock(73412089);
  IF TG_TABLE_NAME = 'cities' THEN px := NEW.world_x; py := NEW.world_y;
  ELSE px := NEW.x; py := NEW.y; END IF;
  IF px IS NULL OR py IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'region_spots' THEN
    IF EXISTS (SELECT 1 FROM cities WHERE world_x = px AND world_y = py)
      OR EXISTS (SELECT 1 FROM temples WHERE x = px AND y = py)
      OR EXISTS (SELECT 1 FROM outposts WHERE x = px AND y = py) THEN
      RAISE EXCEPTION 'World tile occupied' USING ERRCODE = '23505';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM region_spots WHERE x = px AND y = py) THEN
    RAISE EXCEPTION 'Private Region tile occupied' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER region_world_tile BEFORE INSERT OR UPDATE ON region_spots FOR EACH ROW EXECUTE FUNCTION guard_region_world_tile();
CREATE TRIGGER city_region_tile BEFORE INSERT OR UPDATE OF world_x, world_y ON cities FOR EACH ROW EXECUTE FUNCTION guard_region_world_tile();
CREATE TRIGGER temple_region_tile BEFORE INSERT OR UPDATE OF x, y ON temples FOR EACH ROW EXECUTE FUNCTION guard_region_world_tile();
CREATE TRIGGER outpost_region_tile BEFORE INSERT OR UPDATE OF x, y ON outposts FOR EACH ROW EXECUTE FUNCTION guard_region_world_tile();
