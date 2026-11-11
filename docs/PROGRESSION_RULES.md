# Progression Rules

The authoritative list of conditions for building, researching, recruiting and advancing an
Age. The structure follows Ministry of War (community wiki). Rules live in
`apps/game-api/src/modules/progression/progression.rules.ts`; values live in
`docs/GAME_CONFIG.*.json`. After editing a config file, run
`node scripts/sync-game-config.mjs` in `apps/game-api`.

Marked **[adapted]** where the game lacks what the wiki requires, and **[assumed]** where the
wiki gives no number.

## Ages

| Age | Vinh quang | Người chơi | Tòa Thị Chính | Tổng cấp nghiên cứu | Cấp công trình | Mở khóa |
|---|---|---|---|---|---|---|
| Hoang Dã (Savage) | 0 | 1 | 1 | 0 | 1-4 | Tòa Thị Chính, Nhà Kho, Doanh Trại, TT Sản Xuất, 4 mỏ/trại; Bộ binh |
| Bóng Tối (Dark) | 600 | 5 | 4 | 4 | 5-8 | TT Quân Sự, Trường Bắn; Cung thủ |
| Phong Kiến (Feudal) | 2.500 | 10 | 8 | 12 | 9-12 | Chuồng Ngựa; Kỵ binh |
| Lâu Đài (Castle) | 10.000 | 20 | 12 | 28 | 13-16 | |
| Đế Chế (Empire) | 40.000 | 30 | 16 | 48 | 17-20 | |

- Vinh quang thresholds and level bands are from the wiki.
- **[adapted]** The wiki also requires hero level 10/20/40/60, merchant level and "civ value".
  The game has none of these: player level stands in at half the hero level, and total
  research levels stand in for civ value.
- Advancing is instant and free; the wiki lists no cost. Reach it from the Age panel.

### Earning Vinh quang [assumed]

| Source | Amount |
|---|---|
| Finish a building level L | `ceil(8 * 1.3^(L-1))`, doubled for Tòa Thị Chính |
| Finish a research level L | `ceil(5 * 1.3^(L-1))` |
| Win a battle | `10 * NPC level` |
| Claim a quest | 10 |

## Building

To build or upgrade to level L, all of these must hold:

1. One construction at a time per city.
2. L falls within the current Age. Each building gets 4 levels per Age, counted from the Age it
   unlocks in (Stable: 1-4 Feudal, 5-8 Castle, 9+ Empire).
3. **Town Hall opens the Age:** after advancing, Tòa Thị Chính must reach the Age's first level
   (5/9/13/17) before anything else can be built or upgraded.
4. Tòa Thị Chính is at the first level of the Age L belongs to. Doanh Trại is stricter:
   Tòa Thị Chính must be at L or above.
5. The building's dependency is at that same first level:

| Building | Unlocks | Also needs |
|---|---|---|
| Xưởng Cưa, Mỏ Đá, Nông Trại, Mỏ Vàng | Savage | |
| Doanh Trại | Savage | Tòa Thị Chính >= L |
| Nhà Kho, TT Sản Xuất | Savage | Nông Trại |
| TT Quân Sự **[assumed]**, Trường Bắn | Dark | Doanh Trại |
| Chuồng Ngựa | Feudal | Doanh Trại |

6. Enough resources; at most 3 of one type; free tiles.

A site under construction is level 0: it produces, stores and trains nothing, and does not count
toward any requirement. An upgrading building keeps working at its old level.

Cost `base * 1.35^(L-1)`, time `base * 1.3^(L-1)`. These replaced 1.6 and 1.5, and production
per level went from 1.5 to 1.2, because the old curves were unusable at 20 levels. **[assumed]**

## Research

To research a technology to level L:

1. One research at a time per city.
2. Its building is at level L or above. **[assumed]**
3. Its prerequisite technology is met.
4. Enough resources. Maximum level 20.

Runs 1% faster per level of its building (wiki).

| Building | Technology | Effect per level | Requires |
|---|---|---|---|
| TT Sản Xuất | Cày Nặng / Cưa Cung / Cuốc Chim / Luyện Kim | +2% Lương thực / Gỗ / Đá / Vàng **[assumed]** | |
| TT Sản Xuất | Kỹ Thuật Xây Dựng | -1% thời gian xây | Cuốc Chim 5 |
| TT Sản Xuất | Thợ Cung | -1% huấn luyện cung thủ | Cưa Cung 5 |
| TT Sản Xuất | Thợ Rèn | -1% huấn luyện cận chiến | Luyện Kim 5 |
| TT Quân Sự | Sức Bền Cận Chiến | +1% HP **[assumed]** | |
| TT Quân Sự | Tấn Công Cận Chiến | +1% tấn công **[assumed]** | Sức Bền Cận Chiến 5 |
| TT Quân Sự | Giáp Cận Chiến | +1% phòng thủ **[assumed]** | Tấn Công Cận Chiến 5 |
| TT Quân Sự | Sức Bền / Tấn Công / Giáp Tầm Xa | như trên, cho cung thủ | chuỗi tương tự |

Speed bonuses together cannot cut a time below 25% of base.

## Recruitment

Building levels and research are the wiki's (Military Center "Unit Requirements", the Rome unit
tables, Castle). Levels already imply the Age, because a building level belongs to an Age.

| Line | Bậc 1 Thường | Bậc 2 Tinh Nhuệ | Bậc 3 Cận Vệ | Bậc 4 Hoàng Gia |
|---|---|---|---|---|
| **Bộ Binh** (Doanh Trại) | cấp 1 | cấp 6, Sức Bền 2 | cấp 9, Sức Bền 5, Tấn Công 1 | cấp 13, Tấn Công 5, Giáp 1 |
| **Giáo Binh** (Doanh Trại) | cấp 5, Sức Bền 1 | cấp 8, Sức Bền 4 | cấp 10, Sức Bền 7, Tấn Công 3 | cấp 15, Tấn Công 6, Giáp 2 |
| **Cung Thủ** (Trường Bắn) | cấp 1, Sức Bền TX 1 | cấp 4, Sức Bền TX 3 | cấp 7, Sức Bền TX 5, Tấn Công TX 1 | cấp 12, Tấn Công TX 5, Giáp TX 1 |
| **Kỵ Binh** (Chuồng Ngựa) | cấp 1, Sức Bền 5, Tấn Công 1 | cấp 4, Sức Bền 8, Tấn Công 4 | cấp 7, Tấn Công 7, Giáp 3 | cấp 10, Tấn Công 9, Giáp 5 |

Research names are the melee (cận chiến) chain, or tầm xa (TX) for archers.

### Tier 5: Lâu Đài

- **Building:** Lâu Đài unlocks in Đế Chế and needs Tòa Thị Chính 17 and Doanh Trại 17 (wiki).
- **Each unit:** Lâu Đài 1, Giáp 20 of its chain, and its own Tinh Luyện 1.
- **Tinh Luyện research:** needs Trung Tâm Quân Sự 20 from level 1 (wiki). Only that civilization
  sees it. It raises the one stat the wiki names, +1.5% per level, so level 20 is +30%, matching the
  wiki's +18 attack on the Armored Knight's 60.

| Civilization | Unit | Type | Giáp needed | Tinh Luyện raises |
|---|---|---|---|---|
| La Mã | Hiệp Sĩ Giáp Trụ (Armored Knight) | Kỵ | Cận chiến | Tấn công |
| La Mã | Giác Đấu Sĩ (Gladiator) | Bộ | Tầm xa | Phòng thủ |
| Ai Cập | Chiến Xa (Chariot) | Kỵ | Cận chiến | Tấn công |
| Ai Cập | Vệ Binh Anubis (Anubis Guard) | Giáo | Cận chiến | Phòng thủ |
| Ba Tư | Voi Chiến (War Elephant) | Kỵ | Cận chiến | Phòng thủ |
| Ba Tư | Kỵ Sĩ Hồi Giáo (Muslim Cavalier) | Bộ (wiki) | Cận chiến | Tấn công |
| Trung Thổ | Liên Nỏ Gia Cát (Chu-Ko-Nu) | Cung | Tầm xa | Tấn công |
| Trung Thổ | Kỵ Xạ Mangudai (Mangudai) | Kỵ | Cận chiến | Tấn công |

The wiki's Rome table asks Range Armor 20 for the Gladiator while its text says melee research
boosts them; both are kept as written. Other civilizations' Giáp requirement is **[assumed]** from
their unit type, as the wiki gives the requirement only for Rome.

### Stats and cost **[adapted]**

| Unit | HP | Attack | Defense | Wood / Food / Gold | Seconds |
|---|---:|---:|---:|---:|---:|
| Bộ Binh | 100 | 20 | 15 | 0 / 20 / 5 | 30 |
| Bộ Binh Tinh Nhuệ | 157 | 30 | 18 | 0 / 36 / 9 | 44 |
| Bộ Binh Cận Vệ | 243 | 35 | 21 | 0 / 52 / 13 | 56 |
| Bộ Binh Hoàng Gia | 357 | 40 | 29 | 0 / 76 / 19 | 71 |
| Giáo Binh | 100 | 25 | 8 | 5 / 20 / 6 | 35 |
| Giáo Binh Tinh Nhuệ | 157 | 35 | 13 | 8 / 32 / 10 | 48 |
| Giáo Binh Cận Vệ | 243 | 40 | 17 | 12 / 48 / 14 | 62 |
| Giáo Binh Hoàng Gia | 357 | 45 | 25 | 18 / 72 / 22 | 80 |
| Cung Thủ | 60 | 25 | 5 | 5 / 15 / 4 | 30 |
| Cung Thủ Tinh Nhuệ | 80 | 38 | 8 | 8 / 23 / 6 | 39 |
| Cung Thủ Cận Vệ | 120 | 44 | 10 | 11 / 33 / 9 | 50 |
| Cung Thủ Hoàng Gia | 200 | 50 | 13 | 17 / 50 / 13 | 65 |
| Kỵ Binh | 150 | 30 | 10 | 10 / 25 / 10 | 60 |
| Kỵ Binh Tinh Nhuệ | 225 | 35 | 15 | 15 / 38 / 15 | 78 |
| Kỵ Binh Cận Vệ | 338 | 45 | 20 | 23 / 57 / 23 | 103 |
| Kỵ Binh Hoàng Gia | 488 | 50 | 30 | 34 / 85 / 34 | 133 |
| Hiệp Sĩ Giáp Trụ | 938 | 150 | 75 | 100 / 270 / 100 | 465 |
| Giác Đấu Sĩ | 750 | 225 | 36 | 85 / 225 / 85 | 390 |
| Chiến Xa | 1125 | 225 | 75 | 140 / 380 / 140 | 655 |
| Vệ Binh Anubis | 750 | 150 | 36 | 80 / 210 / 80 | 360 |
| Voi Chiến Ba Tư | 1312 | 236 | 45 | 150 / 395 / 150 | 680 |
| Kỵ Sĩ Hồi Giáo | 938 | 173 | 75 | 110 / 295 / 110 | 510 |
| Liên Nỏ Gia Cát | 750 | 150 | 40 | 70 / 180 / 70 | 310 |
| Kỵ Xạ Mangudai | 1125 | 132 | 75 | 100 / 270 / 100 | 470 |

- **Stats:** tier 1 keeps the game's existing numbers. Higher tiers scale them by the wiki's Rome
  tier-to-tier ratios, since the wiki's raw values would all deal minimum damage under this game's
  subtractive formula. Tier 5 converts wiki values at the cavalry scale (HP x1.875, attack x2.5,
  defense x1), except Chu-Ko-Nu at attack 150, about twice the conversion: the wiki says they attack
  much faster, and a round here is one attack. Civilizations share tiers 1 to 4.
- **Cost and time are not the wiki's.** The wiki's 1 / 3 / 6.9 / 8.4 cost curve made Elite and Guard
  traps and Imperial a bargain in this combat. They were solved from duels through the real battle
  code (`battle.balance.spec.ts` keeps them there). At equal budget a higher tier about ties the one
  below or loses slightly; it clearly wins per head and per training second. Training time grows as
  cost^0.65.
- **Tier 5 prices** follow strength, so they are even against each other at equal budget, and on
  average beat Imperial lines by a set margin. Anubis Guard was then priced down by hand, for its
  role against cavalry.
- Population and hourly food upkeep aren't built, so the headcount cap of 5,000 is the only limit
  that favours high tiers beyond time.

Also: one training order per city, at most 100 per order, army cap 5,000, enough resources.
Training runs 1% faster per level of the training building (wiki) plus Thợ Rèn or Thợ Cung.

## Combat counters

From the wiki's unit notes: Bộ Binh beats Giáo Binh, Giáo Binh beats Kỵ Binh, Kỵ Binh beats Bộ Binh and
Cung Thủ. **[assumed]** Cung Thủ beats Bộ Binh: the wiki doesn't say, and without it archers lost to
every line. A favourable matchup deals ×1.25, an unfavourable one ×0.8, weighted by the enemy's mix.
Values live in `combat.counter_multipliers`. Every battle, commanded or not, is fought in
`packages/battle-engine`: a battle nobody commands is the same field with the computer leading both sides.

Who commands: a camp or an outpost attack is commanded by the player who sent the army. A raid on a
player's city is fought live, so the city raided may command its own defence (its soldiers and its
heroes at home) at the same time; whoever isn't there is left to the computer. A zone war or siege is
commanded by every player with an army on the field, and guild members of either side may watch it
without one. **[assumed]** The wiki has defence automatic; commanding it is this game's.

## NPC camps

24 camps across the Ages, levels 1 to 19. Levels 6 to 19 are new; their names come from the wiki's
Monster stats list, but compositions and numbers are this game's, as the wiki's monsters use a
separate stat scale. Levels 1 to 5 keep their armies and rewards, with Vietnamese names.

| Lv | Camp | Age | Enemy troops | Recommended | Wood / Stone / Food / Gold | EXP |
|---:|---|---|---:|---:|---:|---:|
| 1 | Trại Thổ Phỉ | Hoang Dã | 30 | 50 | 100 / 50 / 100 / 25 | 50 |
| 1 | Cướp Rừng | Hoang Dã | 30 | 50 | 150 / 30 / 80 / 20 | 50 |
| 2 | Du Mục Sa Mạc | Hoang Dã | 55 | 110 | 100 / 150 / 150 / 80 | 120 |
| 2 | Toán Đạo Tặc | Hoang Dã | 65 | 120 | 200 / 100 / 200 / 50 | 120 |
| 3 | Trại Lính Đánh Thuê | Hoang Dã | 105 | 190 | 400 / 200 / 400 / 100 | 250 |
| 3 | Bộ Tộc Núi | Hoang Dã | 100 | 170 | 300 / 500 / 300 / 100 | 250 |
| 4 | Đoàn Man Di | Bóng Tối | 170 | 210 | 800 / 400 / 800 / 200 | 500 |
| 4 | Hải Tặc Lên Bờ | Bóng Tối | 160 | 190 | 600 / 300 / 600 / 300 | 500 |
| 5 | Đạo Quân Cổ | Bóng Tối | 250 | 290 | 1200 / 1200 / 1200 / 500 | 1000 |
| 5 | Quân Lãnh Chúa | Bóng Tối | 260 | 320 | 1500 / 800 / 1500 / 400 | 1000 |
| 6 | Quân Nổi Loạn | Bóng Tối | 270 | 310 | 2200 / 1150 / 2200 / 600 | 1500 |
| 7 | Băng Trộm Mộ | Bóng Tối | 270 | 340 | 2500 / 1300 / 2500 / 650 | 2000 |
| 8 | Chiến Binh Cuồng Nộ | Phong Kiến | 340 | 400 | 4300 / 2300 / 4300 / 1150 | 2500 |
| 9 | Cướp Biển Viking | Phong Kiến | 350 | 400 | 4400 / 2300 / 4400 / 1150 | 3000 |
| 10 | Chúa Hải Tặc | Phong Kiến | 370 | 530 | 5800 / 3100 / 5800 / 1550 | 3500 |
| 11 | Quân Berber | Lâu Đài | 580 | 610 | 10100 / 5400 / 10100 / 2700 | 4500 |
| 12 | Quân Nubia | Lâu Đài | 670 | 690 | 11100 / 5900 / 11100 / 3000 | 5500 |
| 13 | Quân Assyria | Lâu Đài | 600 | 810 | 13000 / 6900 / 13000 / 3500 | 6500 |
| 14 | Kỵ Binh Hung Nô | Đế Chế | 750 | 1040 | 19500 / 10400 / 19500 / 5200 | 8000 |
| 15 | Quân Thổ Tấn Công | Đế Chế | 1200 | 1650 | 31000 / 16600 / 31000 / 8300 | 10000 |
| 16 | Vua Voi | Đế Chế | 720 | 2120 | 39000 / 21000 / 39000 / 10500 | 12000 |
| 17 | Thủ Lĩnh Bộ Lạc | Đế Chế | 770 | 2590 | 48000 / 26000 / 48000 / 12800 | 14000 |
| 18 | Tướng Anthony | Đế Chế | 780 | 3210 | 60000 / 32000 / 60000 / 16100 | 16000 |
| 19 | Caesar Đại Đế | Đế Chế | 1240 | 4460 | 83000 / 44000 / 83000 / 22000 | 20000 |

- **Recommended force** is the smallest even split of the Age's best troops that always wins while
  losing under 30% of its value, simulated through the battle engine without research or
  civilization bonuses. It's advice; every camp can be attacked at any time.
- **Rewards** for levels 6 and up pay back the recommended force's losses in resources, with half
  again as profit. Levels 1 to 5 pay back about the losses alone. **[assumed]**
- **Cooldown:** a beaten camp can't be attacked by that city for 30 minutes (10 seconds in fast
  test), set by `npc_enemies.victory_cooldown_seconds`. Without it a strong army could farm glory and
  experience with no limit. A defeat can be retried at once.
- **On the map:** each camp has a tile (`x`, `y`) in its `region`. Its tent is green for an earlier Age than the player's, gold for the same Age and red for a later one.
- Editing camps: change the config and run `scripts/sync-game-config.mjs`, which also updates the
  `npc_enemies` table.

## World map and marching

The world is a grid of 400 x 206 tiles, coordinates `x:y`. Each city gets a tile in its civilization's
land the first time the map needs it. Camps can only be attacked by marching; there is no instant battle.

| Rule | Value | Source |
|---|---|---|
| One-way time | 12 s per tile, at least 60 s (fast test: 0.02 s, at least 3 s) | **[assumed]** |
| Food, paid on departure | soldiers x tiles x 2 x 0.005 | Food cost on the wiki, rate **[assumed]** |
| Most food per march | 10,000 | Wiki, the most a hero carries |
| Marches at once | 3 | **[assumed]**, stands in for heroes |
| Speed by unit | none | Wiki: only siege slows a march, and there is no siege yet |

- Soldiers leave the army on departure and still count toward the 5,000 cap while away.
- The battle runs on arrival; rewards, glory and EXP land then, and the report is shown once. Survivors
  rejoin the army when they get home. An army wiped out has nothing to bring back.
- One march per camp at a time, and a beaten camp's cooldown blocks new marches to it.
- All of this settles lazily when next observed, so it finishes correctly while the player is offline.
- Cities show a diamond by owner activity, from the wiki: seen within 2 days, within 6, or 7 and more.

`world-plots.json` lists tiles of solid land by province, written by `render_world_map.py`. Repainting the
map means re-running camp placement too, as camp tiles must stay on land.

## Lairs and items

35 lairs from the wiki's table: levels 10 to 100, one kind of monster plus a boss, reached by marching
like any camp. Levels 10-50 stand in each country's own land, one set per country; 60-100 stand in three
contested theatres. A lair is instanced, so it is never used up and doesn't vary with other players.

| Lv | Lair | Holds | Recommended | Gold | EXP | Glory | Can drop |
|---:|---|---|---:|---:|---:|---:|---|
| 10 | Hang Heo Rừng Nhỏ | 5 Heo Rừng Nhỏ + Bulldrome | 40 | 10 | 100 | 10 | Rương Nhỏ 50%, Cuộn Tăng Tốc 15 Phút 25% |
| 20 | Hang Heo Rừng | 25 Heo Rừng + Bulldrome | 90 | 80 | 300 | 20 | Rương Nhỏ 65%, Cuộn Tăng Tốc 15 Phút 35% |
| 30 | Hang Sói | 85 Sói Hoang + Vua Sói | 160 | 270 | 700 | 30 | Rương Nhỏ 70%, Cuộn Tăng Tốc 15 Phút 40%, Rương Vừa 10% |
| 40 | Hang Sói Dữ | 145 Sói Hoang + Vua Sói | 260 | 640 | 1300 | 40 | Rương Nhỏ 50%, Rương Vừa 25%, Cuộn Tăng Tốc 15 Phút 40%, Cuộn Tăng Tốc 1 Giờ 10% |
| 50 | Hang Voi | 190 Voi Hoang + Vua Voi | 420 | 1250 | 2200 | 50 | Rương Vừa 40%, Cuộn Tăng Tốc 15 Phút 40%, Cuộn Tăng Tốc 1 Giờ 15% |
| 60 | Hang Voi Dữ | 290 Voi Hoang + Vua Voi | 620 | 2160 | 3500 | 60 | Rương Vừa 55%, Cuộn Tăng Tốc 1 Giờ 25% |
| 70 | Trại Cuồng Binh | 860 Chiến Binh Cuồng + Lão Chính Khách | 850 | 3430 | 5000 | 70 | Rương Vừa 60%, Cuộn Tăng Tốc 1 Giờ 35%, Rương Lớn 8% |
| 80 | Trại Man Tộc | 1170 Man Tộc + Lão Chính Khách | 1150 | 5120 | 7000 | 80 | Rương Vừa 50%, Rương Lớn 20%, Cuộn Tăng Tốc 1 Giờ 40%, Cuộn Tăng Tốc 8 Giờ 5% |
| 90 | Đồn Lính Đánh Thuê | 920 Lính Đánh Thuê + Tù Trưởng | 1600 | 7290 | 10000 | 90 | Rương Lớn 35%, Cuộn Tăng Tốc 1 Giờ 50%, Cuộn Tăng Tốc 8 Giờ 10% |
| 100 | Đồn Lính Hoang | 1405 Lính Hoang + Tù Trưởng | 2400 | 10000 | 14000 | 100 | Rương Lớn 50%, Cuộn Tăng Tốc 1 Giờ 50%, Cuộn Tăng Tốc 8 Giờ 20% |

- **From the wiki:** levels, monsters, bosses, where they stand, the gold loot values, 15 minute cooldown, 10 tries a day.
- **Adapted:** the cooldown and daily limit sit on the city rather than a hero, since there are no heroes yet. Only one march may head for a lair at a time.
- **[assumed]** Monster stats are the wiki's on a game scale (HP x1.4, attack x2, defense x0.6; bosses HP x0.1, attack x0.5, defense x0.6). How many monsters each lair holds is solved from simulated battles, so its recommended force loses under 30%. Wiki amounts run to 28,000 and don't fit a 5,000 army cap. Glory is the lair's level, ten times the wiki's ratio, to matter beside the game's glory needs. EXP and drop odds are this game's.
- **Items instead of equipment:** the wiki's lairs drop hero equipment, skills and potions, which would do nothing without heroes. Until then lairs drop what works now: chests of resources and scrolls that shorten a construction, research or training queue. Each table entry rolls on its own, from the battle's seed.
- A chest gives only what storage can hold, and stays unopened if storage is full.

## Plundering

A march on another player's city, from the map or the War Room (nearest cities first, with each owner's activity).

| Rule | Value | Source |
|---|---|---|
| Savage Age city | Can't be attacked | Wiki |
| Another civilization | Any Age except Savage | Wiki |
| Same civilization | Same Age only; Castle and Empire may raid each other | Wiki |
| Savage Age raider | Can't raid | **[assumed]** |
| Protected stock | 30% of each resource | **[assumed]**, the wiki's Pallets research isn't built |
| Carried per soldier | 100 resources | **[assumed]** |
| Raiding one city again | 30 minutes after a win; none after a loss (fast test: 10 s) | **[assumed]**, stops one army stripping a player in a loop |
| Glory | 10 x (target's Age + 1) to the winner | **[assumed]**, in place of the wiki's Carnage |

- Everyone in the city at arrival defends, at the owner's research and civilization bonuses. An empty city falls with no fight.
- Losses on both sides are permanent. A win takes the unprotected stock up to what survivors can carry, shared in proportion. It leaves the target at once and reaches the raider when the army gets home.
- A draw or a defeat takes nothing.
- The defender sees the raid coming, with its time left, in the tracker and on the map, and gets a report afterwards. The raid resolves whichever player's game looks first, including while the other is offline.
- There's no scouting: the War Room shows level and activity, not stock or army.
- Saved coordinates live in the player's browser.

## Compared with the wiki: not built yet

- **Buildings:** Civic Center, Hero Academy, Hero Monument, War College, Tavern,
  Market, Trade Center, Civilian House, Holy Place, walls, gates, towers.
- **World map:** heroes leading marches, walls and towers defending a city, Carnage, scouting, taking regions, outposts, temples, villages, collection points.
- **Systems:** heroes, merchants, missionaries, population.
- **Technologies** that need those systems: Pallets, Lockstep.

## Heroes

Armies need heroes to lead them. Values are in `heroes` in the game config. From the wiki: grades by colour and their points per level (White 1, Green 1.5, Blue 2, Purple 2.5), the four attributes, a main hero named after the player, tavern guests changing hourly and on upgrade, tavern slots by level, the 15 minute lair rest per hero, and one march per hero. Chosen for this game, not from the wiki: capacity, the army bonuses, the experience curve, gold prices, grade odds, wounds, equipment (ten slots, no durability or repair), and the numbers behind HP, mana, potions and skills.

- **Main hero**: every city gets one (Green, named after the player). It can't be dismissed.
- **Tavern** (`TAVERN`, from the Savage Age): lists guests to hire for gold. The list is fixed per city, hour and tavern level. Slots include the main hero: 1 without a tavern, then 3, 4, 5, 6, 7 at tavern levels 1, 5, 9, 13, 17.
- **Grades**: random attributes in the grade's range. Higher tavern levels improve the odds of non-White grades.
- **Attributes**: Command sets how many soldiers a hero leads (`base_capacity` + Command × `capacity_per_command`). Power adds army attack, Physique adds army defence and HP, Intelligence cuts march food.
- **Marches**: 1 to 3 heroes (`max_per_march`). Their capacities add up; so do their bonuses, capped at `max_army_bonus`, and their food carrying (`world.march.max_food` per hero). A hero leads one march at a time and comes back with it. This replaced the old limit of three marches.
- **Experience**: heroes in a march each get the camp's full `EXP` on victory. Raids and defences give experience for kills by tier (`pvp_exp_per_kill_tier`). Each level gives the grade's points to assign by hand.
- **Lair rest**: moved from the city to each hero, so more heroes means more lairs at once. The daily limit stays per city and counts lairs already marched on.
- **Wounds**: an army wiped out sends its heroes home at once, unavailable for `wound_seconds`.
- **Defence**: up to `max_per_march` of the highest level heroes at home add their bonus to the garrison.
- **Troops (biên chế)**: each hero can keep a default list of soldiers, up to what they can lead. It's only a plan: the soldiers stay home, defending, and picking that hero on the map fills the march form with them, as far as the city has them. Changing equipment can leave a plan over capacity; the march still checks.
- **Equipment**: ten slots (`heroes.slots`): helm, armour, belt, pants, boots, earring, necklace, ring, gloves, weapon. Lairs of level 20+ drop them in Green, Blue and Purple. Each adds one attribute and needs a minimum hero level. Dismissing a hero returns their equipment and belt potions to the bag.
- **HP and mana** (`heroes.vitals`): max HP from level and Physique, max mana from level and Intelligence. Both come back at `regen_per_hour` of the maximum per hour. Each battle costs `battle_hp_cost` of max HP; a wiped-out army leaves its heroes at 0 HP. A hero below `min_hp_to_march` can't march. A hurt hero's attributes count for less, down to `strength_at_zero_hp` at 0 HP.
- **Potions**: HP and mana potions, small (lairs under level 60) and large (60+). Six belt slots of up to 50 each. At the start of a battle a hero drinks from the belt while below `auto_potion_below` HP, or while short of the mana their skills need. Potions can also be drunk by hand.
- **Skills**: 18 skills in four groups (`heroes.skills`, `skill_groups`), each with 5 levels (`skill_max_level`). Six slots open at hero levels `skill_slots`.
  - Reading a skill book puts an unknown skill in an empty open slot at level 1; reading a book of a skill the hero knows raises it one level, in place. The book is used up. Level n needs hero level `level` + (n − 1) × `skill_level_step`.
  - Each level adds the skill's `effect` again; mana per battle grows by `skill_mp_per_level` of the base per level. Forgetting a skill loses its levels.
  - **Tấn công** and **Phòng thủ** (active): the whole army's attack, defence or HP. **Binh chủng** (active): one troop type of the army only (`troop`). Active skills are cast at the start of each battle in slot order while mana lasts, on top of the attribute bonus (which alone is capped at `max_army_bonus`).
  - **Hậu cần** (passive, no mana, always on): march speed (the way home takes as long as the way out), food discount (within `max_food_discount`), loot carried per soldier, and soldiers led. Capped by `passive_caps`.
  - Books drop from lairs of level 10 and up whose level reaches the skill's, 2% each (3% from level 50).

## Guilds

Values are in `guilds`. From the wiki: 50,000 gold to found, free to join, same civilization only, 10 members and 150,000 guild glory to declare war, one declaration a day, a two hour wait before fighting, nine guild levels. Chosen for this game: member capacity, upgrade prices, the cost of declaring, and that members donate gold to a treasury (the wiki's later versions use guild tasks and ore instead).

- A player belongs to one guild. A leader who leaves hands over to the member who gave most; the last member out closes the guild, which isn't allowed during a war it's part of.
- Closing a guild returns its zones to neutral. Outposts in them stay with their owners.
- Each held zone pays the treasury `treasury_gold_per_zone_hour`. The treasury pays for declaring war and for guild levels.

## Contested zones

The 18 contested provinces in `world.zones.definitions` can be held. Holding one recolours it on the map for everyone.

- **Declaring**: the leader only, on a zone their civilization doesn't hold, touching that civilization's land or a zone it holds (within `touch_tiles`). One open war per guild and per zone.
- **Preparing**: anyone of the attacking civilization can send a hero-led march, and anyone of the civilization holding the zone can reinforce. A march has to arrive before the war starts, and it waits there.
- **Fighting**: when `prep_seconds` are up, armies meet in turn, attackers in order of departure against defenders, with the zone's garrison as the last line. A winner fights on with what it has left. The attacker has to clear everyone; a stalemate goes to the defence. Neutral zones have the full garrison, held zones `owned_garrison_share` of it.
- **After**: each army's survivors march home and each hero earns experience for kills. If the attacker wins, its guild takes the zone and each member gains `win_glory`.

Simplified from the wiki: there's no live 20 minute 3v3 battle, flags, towers or steeples, and wars can be fought at any hour rather than in set weekly windows.

## Sieges of famous cities

From the wiki's Contested Zone battles over cities such as Alexandria and Milan, and its Arsenal. The 17 cities of `trade.places` listed in `sieges.cities` can be taken by guilds. Each belongs to a nation; the four capitals (Roma, Cairo, Persepolis, Trường An) are `CAPITAL`, the rest `FAMOUS`. A city no guild holds is held by its own nation.

- **Siege engines** come from the **Arsenal** (Castle Age, needs a Barracks and a Military Center): the Giant Crossbow at level 1 with Siege Vigor 1, the Trebuchet at level 2 with Siege Vigor 2, as on the wiki. Each takes 3 population. They carry `building_damage`, raised by Siege Assault research like their attack, and by 10% for Egypt (`civ_building_damage`). Siege Vigor, Siege Assault and Siege Armor at the Military Center raise their HP, attack and defence.
- **Defences** by size (`sieges.sizes`): a garrison of Imperial troops, a city wall (`wall_hp` per stretch, `gate_hp` for the gate), a number of arrow towers (`sieges.tower`: HP, attack, volleys) and the centre's HP. A city a guild holds keeps `owned_garrison_share` of its garrison; walls, towers and centre are whole again for every siege. **[assumed]** The wiki gives no wall numbers: a famous city's wall is 40,000 a stretch and its gate 20,000, a capital's twice that.
- **Declaring**: the guild leader, on a city their nation doesn't hold, with the same guild limits as a zone war (members, glory, one war at a time, wars per day) and `sieges.declare_gold` from the treasury. A capital can be besieged only once the guild holds `capital_requires_held` other cities of that nation, unless it is taking back its own.
- **Preparing**: as for zones. The attacking nation rallies to the city; the holding nation sends defenders. Marches must arrive before `prep_seconds` are up.
- **Fighting**: one battle on the field (see `packages/battle-engine` and API_SPEC "Wars fought live"), commanded live by the players who are there or by the computer. The wall runs across the field in five stretches with the gate in the middle; nobody passes a standing stretch, shots fly over it, and a fallen stretch is open to all. Siege engines strike walls, towers and the centre for their building damage; other troops hit stone `wallDivisor` (300) times weaker than they hit soldiers, so an army without engines can break the gate in a couple of minutes but bleeds under the towers and archers while it does.
- **Winning**: the city falls when the centre's HP reaches 0 or every defender is dead, as on the wiki; otherwise the defence holds. The guild takes the city, its flag shows on the world map, each member gains `sieges.win_glory`, and the treasury draws the city's `treasury_gold_per_hour`.
- **Reports**: every army's report shows the wall, towers and centre left; the city keeps the last siege for the map.

Simplified from the wiki: no live 20 minute battle with 15 heroes a side; engines don't target towers by choice; normal troops don't strike the centre.

## Outposts

Values are in `outposts`. From the wiki: built in a zone your guild holds, 100,000 gold, 5,000 / 40,000 / 100,000 glory for the first three, loyalty lost per win, a one hour wait between attacks, capture on a further win at zero loyalty, enemy troops destroyed on capture, raising loyalty by donating.

The wiki's outposts are small second cities with their own buildings and training. **Here they're simpler**: a place on the map, not a city.

- **Shorter roads**: every march sets out from home or the nearest outpost, whichever is closer, for less time and food. It returns the same way. This is the wiki's stated benefit of holding zones.
- **Income**: `production_per_hour`, stored for up to `max_stored_hours`, collected by hand.
- **Garrison**: up to `max_garrison` soldiers, moved instantly, but not with an attack coming, since that would dodge it. They defend the outpost, not the city, and still count toward the army cap.
- **Attacks**: only by another civilization, and only if that civilization holds the zone. A win takes `loyalty_loss`; at zero, a further win captures it if the attacker has glory for another outpost. The new owner starts at `loyalty_after_capture`.

## Merchants and villages

Values are in `trade`. From the wiki: a trade building from the Feudal Age, merchants with colour grades, goods bought in villages and famous cities but sold only in famous cities, a profit that grows with distance carried, one hop further every 10 levels, and the wiki's goods with their price to weight ratios. Chosen for this game: prices and weights at a tenth of the wiki's to suit this economy, the profit per tile, carrying capacity, travel speed, and the 38 places (17 famous cities and a village in each contested or wild province).

- **Hiring**: at the Trade Post, up to `agents.slots` by its level. The list changes hourly and on upgrade.
- **A trip**: load gold at home, travel to a place within reach, buy what it sells, carry it to a famous city, sell it all. Gold stays on the merchant until it's home and unloaded. The way home is always open, whatever the distance.
- **Profit**: each item sells at price × (1 + tiles from where it was bought × `profit_per_tile`), capped at `max_profit`. Selling where you bought earns nothing. Profit becomes experience, and level adds capacity by grade.
- **No risk**: merchants can't be attacked, which the wiki doesn't mention either. Unloading more gold than storage can hold is refused, since storage would discard it.

## Religion and territory

Values are in `religion`. From the wiki: a holy building and missionaries with grades, worship at three speeds and their relative gains and costs, four missionary skills, a base influence of 3, land in a diamond of 2r² + 2r + 1 squares, bonuses of 1% at 100 tiles to 10% at 1000, nothing beyond that, temple limits by glory from 5,000 up, defaming temples to zero before destroying them on your own land, taxing rival cities on your land once a day, and each nation's own reward.

Chosen for this game: spirit per tile of radius, missionary skill effects, gold costs for building and taxes, durations, the temple limits below 5,000 glory, and how overlapping temples are settled.

- **Holy Place** (`HOLY_PLACE`, from the Dark Age): building it creates the home temple, which can't be destroyed.
- **Spirit**: worship costs gold and adds spirit for `worship_seconds`, faster with a missionary assigned and with Pray. A temple's radius is spirit ÷ `spirit_per_radius`, up to its influence: `base_influence` + the Proselytize tech + Missionize ÷ `missionize_per_influence`.
- **Territory**: every land tile in reach (`modules/army/world-land.json`). Where rival temples overlap, the higher of (spirit × nearness to the temple) holds the tile. Each player's count is stored when anyone's religion panel is read, so it can lag for someone who hasn't looked.
- **Temples**: built on your own land with a free missionary, who stays assigned. Limits follow `temple_glory`, not counting the home temple.
- **Bonus**: `territory_tiers` adds to soldiers' HP in every battle, and to attack and defence in zone wars. Rome gets the HP twice; China builds faster, Egypt researches faster and Persia's merchants carry more, each by the same share. Displayed unit stats in the army panel don't include it.
- **Defaming**: a free missionary sent at a temple of another civilization within reach of your own land (`defame_reach`) comes back after `defame_seconds` having taken spirit, more with Defame, less against a Pious missionary there. The temple's owner sees who did it and when. A temple at zero spirit on your land can be destroyed.
- **Tax**: `tax_gold` once per `tax_cooldown_seconds` from each rival city on your land. The gold is the land's yield: the city taxed loses nothing.

Not built: the Missionize action (temporary land), Dispel, spirit stored per tile, and spirit fading without worship. Territory on the map is drawn as each temple's diamond, so overlaps look shared even though the server gives each tile to one owner.

## How many of each building

From the wiki's own notes: every building is limited to one per city, except Civilian Houses at ten. This game has no Civilian Houses or population, so the limit is one for every ordinary building (`city.limits.max_same_building_type`). Cities that built more under the old limit of three keep them; nothing is taken away.

Walls and towers are the exception, as pieces rather than buildings: `max_count` on each definition.

## Walls, towers and gates

The wiki lists these as Dark Age buildings needing Town Center 5, at 240 wood, 360 stone, 240 metal for a tower and only one level. It doesn't say how they work in battle or how many a city may have. So the tower's price is the wiki's, and the rest is chosen for this game: the wall and gate prices, the counts, the bonus and the refund.

- **Laid out by the player**: nothing is built in. Pieces go up at once with no construction queue, one click or a drag across the ground at a time, on the city's own ground or the `city.outer_ring` tiles around it. Each joins its neighbours.
- **Limits**: 200 wall pieces, 30 towers, 4 gates.
- **Effect**: when raided, they stand on the battlefield (`buildings.defense.field`). The Wall pieces make a wall across the field in `segments` stretches, `wall_hp_per_piece` health each piece; the Gates make the gate in its middle, `gate_hp_per_gate` each; the Watch Towers stand behind as up to `max_towers` towers sharing `tower_hp` and `tower_attack` each. Without a Wall piece there is no wall at all. Soldiers barely scratch stone (`combat.field.rules.wallDivisor`); siege engines bring it down.
- **Pulling down**: a piece can be removed for `refund_share` of its cost, to change the layout.

## Population

Values are in `population`. From the wiki: soldiers and buildings both use population, Civilian Houses raise the limit, ten houses at most, and the house table (56, 144, 264 ... up to 2,000 per house from level 10).

Chosen for this game: a base of 300, 50 more per Town Hall level, 2 people per level of each working building, and 1 per soldier.

- Soldiers count wherever they are: at home, marching, waiting at a war, stationed in outposts, and in training.
- Building or upgrading anything but a Civilian House or the Town Hall needs room for 2 more. Training needs room for every soldier ordered. Both show as a requirement.
- Walls, towers and gates use no population.
- Cities already over the limit keep everything. They build Civilian Houses until there's room again.

## Loyalty

Values are in `loyalty`. From the wiki: below 90 production falls, at 40 it stops; new buildings and research raise loyalty, Military Center research and over-recruiting lower it, as does losing soldiers; it falls about 3 a day; gold can be donated at 10,000 for a point, once a day.

Chosen for this game: +1 per building or research completed, -1 per Military Center research, -1 per 100 soldiers lost (camps, raids, defence, zone wars, outposts), -2 for training past 90% of the population limit, and a straight line from 40 to 90 for production.

Loyalty is stored per city with the time it was set, and the daily fall is worked out whenever it's read.

## Military rank (Carnage)

Values are in `carnage`. From the wiki: Carnage comes from killing other players' troops and anything in a Contested Zone, by tier (about 0.1 for tier 1 up to about 1 for tier 5), at a third against one's own civilization. The ranks run Recruit, Private, Sergeant, Master Sergeant, Captain, Cavalier and on to Commander in Chief.

Chosen for this game: the thresholds are the wiki's divided by 100 (Private at 240 rather than 24,000), since armies here are far smaller. The wiki gives no thresholds above Cavalier, so those are extrapolated. The wiki's talents unlocked by rank aren't built: the rank is a title shown on the avatar and profile.
