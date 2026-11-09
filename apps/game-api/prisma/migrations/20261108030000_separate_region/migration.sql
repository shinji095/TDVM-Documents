-- Region belongs to a city and no longer reserves a tile on the shared world.
DROP TRIGGER IF EXISTS region_world_tile ON region_spots;
DROP TRIGGER IF EXISTS city_region_tile ON cities;
DROP TRIGGER IF EXISTS temple_region_tile ON temples;
DROP TRIGGER IF EXISTS outpost_region_tile ON outposts;
DROP FUNCTION IF EXISTS guard_region_world_tile();
DROP INDEX IF EXISTS region_spots_x_y_key;
-- Keep spot IDs/ownership; convert positions once from the active configured Region layout.
WITH active AS (SELECT config FROM game_config_versions WHERE status = 'ACTIVE' ORDER BY version DESC LIMIT 1),
points AS (
 SELECT p->>'id' AS key, (p->>'x')::int AS x, (p->>'y')::int AS y FROM active, jsonb_array_elements((config::jsonb)->'region'->'deposits') p
 UNION ALL
 SELECT p->>'code', (p->>'x')::int, (p->>'y')::int FROM active, jsonb_array_elements((config::jsonb)->'region'->'mobs') p
)
UPDATE region_spots s SET x = p.x, y = p.y FROM points p WHERE s.key = p.key;
CREATE UNIQUE INDEX region_spots_city_id_x_y_key ON region_spots(city_id, x, y);
ALTER TABLE marches ADD COLUMN coordinate_space TEXT NOT NULL DEFAULT 'WORLD';
-- In-flight old orders keep endpoints, arrival times and resource charges intact.
UPDATE marches m SET coordinate_space = 'REGION_LEGACY' FROM npc_enemies n WHERE m.npc_enemy_id = n.id AND n.code LIKE 'REGION_MOB_%';
