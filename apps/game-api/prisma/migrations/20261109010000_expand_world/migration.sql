-- World v2: eight times the width/height. Private City/Region positions are untouched.
-- Negative staging prevents transient collisions with immediate unique (x,y) indexes.
UPDATE cities SET world_x = -world_x*8-1, world_y = -world_y*8-1 WHERE world_x IS NOT NULL;
UPDATE cities SET world_x = -world_x-1, world_y = -world_y-1 WHERE world_x < 0;
UPDATE temples SET x = -x*8-1, y = -y*8-1;
UPDATE temples SET x = -x-1, y = -y-1;
UPDATE outposts SET x = -x*8-1, y = -y*8-1;
UPDATE outposts SET x = -x-1, y = -y-1;
UPDATE agents SET from_x = from_x*8, from_y = from_y*8 WHERE from_x IS NOT NULL;
UPDATE marches SET from_x=from_x*8, from_y=from_y*8, to_x=to_x*8, to_y=to_y*8 WHERE coordinate_space='WORLD';
-- Existing departures, arrivals, return times and previously charged food are retained.
CREATE INDEX IF NOT EXISTS cities_world_viewport_idx ON cities(world_x,world_y);
