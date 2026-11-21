# Battlefield art

The Roman review scenario uses original ImageGen art. Open
`/battle-review.html?scenario=roman&start=battle` to see them in the actual battle screen.
The scenario uses the shared engine and an in-browser checkpoint transport.

## Battlefield terrain

Biên Ải Ven Biển and Công thành Lutetia use original ImageGen art inspired by the
composition of the supplied game references. The two 1619 × 971 sources were
encoded as WebP at quality 88. The battle engine places rock and water blockers
inside a selection of the painted areas. Lutetia's stone road is aligned with the
live gate, and the wall, towers and keep are rendered over the ground.

| Review scenario | World size | Terrain file | SHA-256 |
| --- | --- | --- | --- |
| Biên Ải Ven Biển | 5000 × 3000 | `roman/coastal-frontier.webp` | `a8dc86470c5664daa6481e50a3a3a6e97c5ae02eb8885b105f046891d9fbeeb3` |
| Công thành Lutetia | 4400 × 2640 | `roman/lutetia-terraces.webp` | `aab9fae5029e8862208d175dfd9b7ad9eb5f749b41f247767b1f56b854b85cc9` |

The scenario picks terrain separately from the armies. Rome uses the existing open plains,
Egypt uses sand and dunes, Persia uses rocky highlands, Zhongguo uses a river valley, and the
siege uses a worn road aligned with the gate. Those five backgrounds are presentation-only.
If the selected image is unavailable, the field uses its corresponding ground palette and
grid. The new ImageGen sources were encoded as 1440 × 864 WebP images.
[Terrain generation prompts](terrain-prompts.json)

| Terrain file under `public/assets/battle` | SHA-256 |
| --- | --- |
| `egypt/field.webp` | `98aa9de2835bd81d357eb9f71b9f6e7903f46216af183574a56cc9e2e888fdf2` |
| `persia/field.webp` | `08b478f12d8feb0849340d29211b782c98ce1f036766aae4dc3536d5b12a1418` |
| `zhongguo/field.webp` | `e93b747e48c794a8451e4faf2ad4bd9eef1eb5f6d2bab4600cbc9aa0016f87ca` |
| `roman/siege-field.webp` | `ffada6474dbde316188648af3908778ecc73967f727eb29dca64c2ba50da0460` |

New NPC battles select an encounter terrain when the server creates the field. Camps use
mountain passes, region hunts use a ford, and boss lairs use a rocky arena with a ramp.
The renderer and engine share the same feature coordinates. Rock and deep water block
movement, and traversable slopes use 65% of base movement before integer rounding.
The existing siege geometry remains independent. The encounter backgrounds were generated
with ImageGen as complete scenes, including cliff edges, scree, riverbanks and the ford.
The renderer draws schematic features while the image is unavailable. [Prompts](npc-terrain-prompts.json)

| Encounter file under `public/assets/battle/npc` | Size | SHA-256 |
| --- | --- | --- |
| `camp.webp` | 1440 × 864 | `925713e0791a4eb09a193c6aad0d9acf1ced8a272d12e57bb96e136d259ecdf4` |
| `hunt.webp` | 1440 × 864 | `094f0cdb1851dd129a96355da22894b12006d1eac7aeb72ea0806942a01ed5c5` |
| `boss.webp` | 1440 × 864 | `1e0a7f4a0869efc8b60c34786385dfdf91685c2427e93ab2b44356f643b36fc1` |

## Siege architecture

The transparent Roman siege pieces are under `public/assets/battle/roman/siege`.
The renderer places the wall, gate, tower and keep against their engine positions,
draws collapsed buildings with the matching ruin art, and shows rubble beside open
wall passages. Six ImageGen pieces were cropped, alpha-trimmed and encoded as WebP.

| Piece | Size |
| --- | --- |
| `gate.webp` | 440 × 319 |
| `keep.webp` | 440 × 372 |
| `keep-ruins.webp` | 440 × 313 |
| `tower.webp` | 245 × 440 |
| `tower-ruins.webp` | 395 × 440 |
| `wall.webp` | 285 × 440 |

> A true transparent alpha sprite atlas with EXACTLY three columns and two rows of isolated Roman fortress structures for a realistic ancient strategy game, 3:2 landscape. All six centered in their own cells with clear gutters. Overhead three-quarter tactical camera, warm natural light, weathered limestone, subtle terracotta details, muted tan palette. Top row left to right: one tall Roman square watchtower with battlements; a large Roman citadel keep with terracotta hip roof and two small standards; fortified Roman gatehouse with closed heavy wooden gate. Bottom row: vertical limestone curtain wall segment extending in screen depth from top to bottom, visible masonry and crenellations; same watchtower collapsed to rocky rubble; same citadel reduced to a ruined roofless shell. All structures isolated with no ground plane, no shadows beyond structure footprint, no text or border. Full complete silhouettes.

## Unit art

The Lạc Dương hero review uses `public/assets/battle/zhongguo/mounted-heroes.webp`,
a 576 × 248 transparent atlas with mounted Triệu Vân and Hạ Hầu Đôn. Its columns
show idle, two canter poses, and the raised-weapon cast. NPC encounters use the same
mounted art as generic commander variants.

The three NPC unit atlases have 576 × 372 pixels. Each row uses four 144 × 124 cells
for idle, two movement poses, and attack. They were generated with ImageGen and
normalized at the existing battle sprite anchor. [Prompts](npc-terrain-prompts.json)

| File under `public/assets/battle` | Rows | SHA-256 |
| --- | --- | --- |
| `zhongguo/mounted-heroes.webp` | Light horse commander, dark horse commander | `7253f64fcd0d1571ea7c6252e998ee6bcca89fcf10f5f1e8b3659bc602903708` |
| `npc/animals.webp` | Boar, wolf, wolf boss | `467a16fcd5bba78bc0df32e8037a5e9fb2c432920858788a82c9a6b6deb11c3a` |
| `npc/bandits.webp` | Foot raider, archer, horse raider | `f3c480ba77a146c680d34ab8fef40e040426c49758d0af8a1bf28bfcf08cccf1` |
| `npc/leaders.webp` | Elephant, elder, tribal chief | `464be74423e2362cb1a10b946035b8fb804d9dfcb94ffeb86e8660e2bf37b116` |

The `egypt`, `persia` and `zhongguo` review scenarios pit each civilization against Rome.
Each side selects its own sprites. The three additional transparent atlases are at
`public/assets/battle/<civilization>/soldiers.webp`. Each atlas is 576 × 744, with six
rows of four 144 × 124 frames, ordered idle, two travel poses and attack. The first four
rows show infantry, spearmen, archers and cavalry. Rows five and six show the following
units in order.

| Civilization | Row 5 | Row 6 |
| --- | --- | --- |
| Egypt | Chariot | Anubis guard |
| Persia | War elephant | Heavy cavalryman |
| Zhongguo | Repeating crossbow | Mangudai |

The new sprites were generated with ImageGen, aligned at ground level and encoded as
transparent WebP. The renderer draws arrows independently of the unit sheet. The art
uses the unit's weapon and mount for presentation, including where the engine classifies
that unit under a different troop type. [Generation prompts](civilization-prompts.json)

| Atlas | SHA-256 |
| --- | --- |
| `egypt/soldiers.webp` | `cc28e2c2c71e2244f152f70647426bb1b56dad91bcb6e3b6448008ed3942734d` |
| `persia/soldiers.webp` | `c44469dca5bedcacd97ca3ace4d005e06a08bc76f40e1c6f870115498074858e` |
| `zhongguo/soldiers.webp` | `7b9eb11876f8cbf21adc8823c5f5f94e2d26f17bc19ff54cdfde0e74f84567cc` |

| Runtime asset under `public/assets/battle/roman` | Size | SHA-256 |
| --- | --- | --- |
| `soldiers-motion.webp` | 1152 × 248, alpha | `b971a3f8b2c74bd72798f0d73580d8cbcd0e754c7e0e2667f49683f0e60d3512` |
| `soldiers-combat.webp` | 576 × 248, alpha | `ccab20270d2747867b0df404e2792878473fbb7ff4445c6fc741d29d6eefef72` |
| `soldiers-pike-cavalry.webp` | 1152 × 248, alpha | `6627f2ef5c7e02dbb9827c025b7e5d777fc39bc8916db2de29ce8aca7990fd68` |
| `soldiers-special-siege.webp` | 576 × 496, alpha | `2810a1dec7b9cd8d5f936fba18ff561cf7ae6b05151e1a9ccfd9fa9c24760bbe` |
| `field.webp` | 1440 × 864 | `4126e11b318772d058e28dd17cfe2f89caa20bdfeb3d1403276f0f0bab90c040` |

The atlas is an 8 × 2 grid of 144 × 124 cells encoded to WebP. The ground anchor is
(64, 116). The rows contain infantry and archers. The columns contain the original idle pose,
six running poses from the new reference sheet, and the original strike pose. The renderer
advances running frames with ground distance, blends state transitions, and mirrors left-facing
formations. The field was resized and encoded to WebP.
The combat atlas uses the same cell size and anchor. Each row has four poses. Infantry brace,
thrust, recoil and reset. Archers raise, draw, release and lower. The front soldier sets the
visual contact time and the other soldiers follow with short delays.
The combined pike and cavalry atlas contains idle, four travel poses, brace, strike
and recovery in each row. Both rows use 144 × 124 cells. The horse is scaled up in the
renderer and uses five widely spaced slots per full squad.
The special and siege atlas is a 4 × 4 grid of 144 × 124 cells. Its rows are gladiator,
armored knight, giant crossbow and trebuchet. Its columns are idle, two travel poses
and strike. Open `/battle-review.html?scenario=roman-special&start=battle` to see all four.
Underfoot colors follow the viewer's side. Friendly units use green and opponents use red.
Regular troop ranks share their troop-type animations and display a numeral beside the head
count. Imperial troops also have a gold glow around their battlefield badge and troop card.

## Generation prompts

### Commander and infantry sequences (November 2026)

`heroes/commanders-sequence.webp` and `heroes/infantry-sequence.webp` replace the
four-pose sheets for mounted heroes and ordinary FOOT units respectively. Each
sheet has eight columns and four civilization rows. Layout, generation sources
and pose order are recorded in `public/assets/battle/heroes/animation-manifest.json`.
Unique special infantry, archers, pikes, cavalry and siege retain their existing
dedicated sheets. Civilization identity is independent of battle side.

The sequence renderer uses native image dimensions divided by eight and four;
the logical ground anchor remains `(72, 116)` in the 144 × 124 destination cell.
Walking uses four articulated poses. Combat uses anticipation, contact,
follow-through and idle recovery, with hit reactions scheduled at contact.
Do not cross-fade silhouettes or add a second whole-body bounce to these sheets.
Each soldier advances gait by ground distance and settles onto the next planted
foot when stopping. `npm run test:motion` verifies timing, stopping, frame-rate
independence and reduced-motion behavior.

### Soldiers

Create a production 2D ancient Roman isometric strategy game sprite sheet, 4 columns by 2 rows of equal cells, on true alpha transparent background. Each cell has ONE isolated, fully visible human from helmet to boots, neutral foot anchors near bottom center of its cell, large transparent gutters between sprites, zero cell overlap. The view is orthographic from 30 degrees overhead, three-quarter right, feet facing SCREEN RIGHT in ALL 8 cells. Camera, soldier size, proportions, weapon length and soft daylight identical. Realistic miniature from a high fidelity Blender render with readable silhouette, warm bronze and weathered iron, muted ivory and terracotta. No ground, no shadow, no text or grid. TOP ROW same Roman legionary in 4 poses: (1) idle shield held steady, (2) long running stride shield forward, (3) opposite running stride, (4) attack thrusting short sword out to the right. Legionary has an oval broad dark terracotta shield with bronze trim, iron helmet, offwhite tunic, bronze armor. BOTTOM ROW same distinct Roman archer in 4 poses: (1) ready pose holding a clearly curved bow low, (2) long running stride carrying bow, (3) opposite running stride carrying bow, (4) firing bow drawn to the right, extended arms. Archer has an olive linen tunic, leather armor and small iron helmet, longbow and visible quiver, no shield. Use a clean regular horizontal 4x2 atlas, margins safe around weapons, visually consistent full figures for a game played at small scale.

### Six-frame running cycle

The input is a STYLE AND CHARACTER REFERENCE for a 2D strategy game's Roman legionary (top) and Roman archer (bottom). Create a NEW animation atlas with EXACTLY six columns and two rows, total 12 isolated full-body characters, one per equal cell. Very wide landscape 3:1 canvas, generous blank spacing, real transparent alpha. All 12 figures face SCREEN RIGHT, in the same three-quarter camera angle as the reference. Keep helmet, shield, bow, armor, colors and realistic pre-rendered miniature style from the reference. Top row is the SAME legionary running, bottom row is the SAME archer running with bow held across his front. Each row shows the six consecutive frames of one running gait cycle, strict frame instructions from LEFT to RIGHT: (1) near leg extended forward and far leg trailing, (2) near leg weight bearing, far leg bent and passing underneath, (3) near leg pushing off behind, far knee raised in front, (4) far leg extended forward and near leg trailing, (5) far leg weight bearing, near leg bent and passing underneath, (6) far leg pushing off behind, near knee raised in front. Keep anatomical proportions and consistent heading, camera, lighting, figure scale and placement, and make the stance phases clearly different from each other. Maintain separation between all figures so no cell crosses into a neighbor. No label, text, ground, shadows, frame or grids. Both feet visible.

### Combat poses

Create a new game animation atlas with EXACTLY 4 columns × 2 rows. Reference is for the identical two character designs, camera and rendering. Each cell contains one isolated full-body figure facing SCREEN RIGHT, all feet fully visible, same scale, same camera, ample transparent gutters, true alpha, no labels or ground. Soft overhead daylight, realistic 3D-rendered ancient Roman miniature, same armor colors. Treat each row as ONE continuous attack with PLANTED feet and consistent foot positions within its row. TOP ROW, shield legionary with shield in left hand and short sword right: (1) BRACE in a low staggered stance, front knee flexed, shield up, sword pulled back close to hip (2) THRUST, front knee loaded, lean chest forward, extend sword arm level to right past shield (3) RECOIL, keep same two boots on ground, sword half withdrawn with elbow bent and blade pointing right and a little up (4) RESET, torso upright over same staggered feet, shield held in front and sword lowered. BOTTOM ROW, olive-clad archer with quiver and leather armor: (1) RAISE, left arm starts to raise bow to right with right hand gripping string near chest (2) ANCHOR, bow full draw, left arm straight to right, right hand pulled back against cheek and arrow parallel with ground (3) RELEASE, bow arm still extended, released string straight, right hand follows through behind cheek, no arrow (4) LOWER, bow lowered diagonally to the right, string relaxed, right arm dropping. Emphasize readable differences in the positions of arms, weapons and weight shifts. Keep equipment and character anatomy consistent. Wide 2:1 landscape regular grid.

### Pike and cavalry

Create a 4 columns by 2 rows wide sprite atlas for a photorealistic pre-rendered Roman strategy game. Reference is style, lighting and camera only. Isolated figures facing screen RIGHT, viewed in slight overhead three-quarter view, true transparent alpha, no shadows, no captions, wide clear gutters, no clipping. Keep figure scale, equipment, angle, foot or hoof ground anchor constant across each row. TOP ROW same Roman spear infantry soldier, bronze helmet, dusty cream tunic, small oval shield in left hand and LONG spear in right hand, readable spear always points diagonally up-right or horizontally right, keep it inside cell. Four sequential poses left to right: idle upright spear angled diagonally; running long stride spear angled forward; running opposite leg bent passing; low combat thrust with spear extended horizontally right, both feet braced. BOTTOM ROW same Roman cavalryman in bronze armor and dark russet cloak mounted on same bay horse with black mane. Four poses: standing with sword held up; canter forelegs extending; canter gathered legs and lifted hind hooves; braced horse and rider leaning forward extending sword. Rider clearly seated with the reins in his left hand, horse full body head hooves and tail visible in all four cells. Exact 4 columns 2 rows at equal spacing, same natural body and mount anatomy, same camera and consistent realistic miniature appearance. No ground or other objects.

New transparent Roman tactics animation atlas, 4 columns and 2 rows, exact 8 isolated full characters with generous gutters. Match reference camera, screen right facing, overhead three-quarter, and identical two soldiers with the same gear. Top row same cream tunic bronze shield and spear infantry: (1) run passing pose, front foot under center of gravity and other foot lifting (2) running push off and raised lead knee, spear pointed up-right (3) combat brace, two feet grounded, crouch, spear drawn back near hip tip pointed right (4) recovery after thrust, return elbow near torso, spear angled slightly up-right and both feet grounded. Bottom row same mounted Roman sword rider with dark russet cloak, same bay horse black mane: (1) canter with one leading forehoof touching ground, other front hoof bent, hind hooves trailing (2) canter with hind hooves pushing off and forehooves beginning to lift (3) prepare swing, horse in square grounded stance, rider rotated back with sword raised near right shoulder (4) recovery, horse hooves grounded, rider leans forward with sword held low at horse's neck. Full legs hooves and weapons in frame, isolated cells, natural horse anatomy, consistent size, no scenery, no text no borders, true alpha transparency.

### Special units and siege engines

A game sprite sheet with exact 4 columns and 4 rows, square canvas, true alpha transparency. Reference image is for realistic pre-rendered Roman strategy-game style, camera and light. Every cell contains one isolated full subject facing screen right, from slightly overhead three-quarter view. Leave generous gutters, no shadows, scene, text or border. In each row columns are idle, travel pose A, travel pose B, strike. ROW 1 Roman gladiator with bare right arm, bronze crested enclosed helmet, small circular shield, curved sword and leather skirt. Idle guarded, two alternating running poses, then slashing with sword. ROW 2 Roman armored knight riding a bay horse with heavy segmented bronze horse armor and red cloth, full horse with feet and tail, armored helmet and longsword. Stand, extended gallop, gathered gallop, then slash from saddle. ROW 3 ancient Roman giant wheeled ballista, dark wooden frame, bronze fittings, bow arms and large bolt, no people. Idle loaded, two rolling variants with different spoke rotation, then fired bolt absent and string released. ROW 4 wheeled wooden trebuchet, broad triangular frame and long swinging arm with rope sling, no people. Idle with arm lowered, two rolling variants with arm secured and different spoke rotation, then strike arm swung steeply upward. Four clearly distinct units, same subject design and footprint repeated within each row, fully inside each cell, isolated against transparency.

### Terrain

Create an environment texture for the entire playable battlefield of a realistic ancient Roman isometric tactics browser game. 5:3 landscape, straight-down orthographic ground-only view so foot sprites are composited on it. Sun-parched olive green grasses with subtle tiny tufts and scattered small pebble clusters, patches of ochre brown hard packed earth, a large open roughly horizontal worn clearing gently curving through the middle, faint wheel ruts, worn grass at edges, warm soft daylight. Realistic detailed terrain material with gentle painted finishing, coherent dusty sage and earth palette, low contrast in the playable center and slightly darker mossy edges. The entire rectangle is navigable ground. Uniformly fine miniature scale, even exposure. No horizon, no sky, no mountains, no large rocks, no trees, no buildings, no armies, no paths bounded by obstacles, no shadows of tall objects, no text, no interface, no frame.
