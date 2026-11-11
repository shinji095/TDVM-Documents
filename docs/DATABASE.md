# PROJECT CIVILIZATION – DATABASE DESIGN

**Version:** 1.1  
**Status:** MVP Baseline – Ready for Implementation  
**Database:** PostgreSQL  
**ORM:** Prisma  
**Backend:** NestJS + TypeScript

---

## 1. Overview

Database được thiết kế theo mô hình Modular Monolith.

Các nguyên tắc:

1. PostgreSQL là nguồn dữ liệu chính thức.
2. Server là nơi duy nhất quyết định trạng thái game.
3. Tất cả thao tác thay đổi tài nguyên, công trình, quân đội và kết quả chiến đấu phải được xác thực ở backend.
4. Các thao tác tiêu tốn tài nguyên phải được thực hiện trong transaction.
5. Không lưu các giá trị có thể tính toán lại nếu không cần thiết.
6. Các thông số gameplay lấy từ Game Config, không hardcode trong service.
7. Sử dụng UTC cho toàn bộ timestamp.
8. Các thao tác có khả năng được retry phải hỗ trợ idempotency.

### 1.1 Naming convention

- Table: `snake_case`, số nhiều.
- Column: `snake_case`.
- Primary key: UUID.
- Foreign key: `{entity}_id`.
- Timestamp: `TIMESTAMPTZ`.
- Resource amount: `BIGINT`.
- Percentage, multiplier và số thập phân: `DECIMAL`.
- Enum: uppercase.

---

## 2. Database Modules

| Module | Tables |
|---|---|
| Authentication | users, refresh_tokens |
| Player | players |
| Civilization | civilizations |
| City | cities, city_tiles |
| Economy | player_resources, resource_ledger |
| Building | buildings, construction_queues |
| Army | army_units, training_queues |
| Battle | battles, battle_armies, battle_rounds, battle_rewards |
| World | npc_enemies |
| Quest | player_quests, quest_progress |
| Configuration | game_config_versions |
| System | idempotency_keys |

---

## 3. Entity Relationship

```mermaid
erDiagram
    users ||--|| players : owns
    players ||--o| civilizations : selects
    players ||--|| cities : owns
    cities ||--|| player_resources : contains
    cities ||--o{ buildings : contains
    cities ||--o| construction_queues : has
    cities ||--o{ army_units : owns
    cities ||--o| training_queues : has
    cities ||--o{ battles : participates
    battles ||--o{ battle_armies : records
    battles ||--o{ battle_rounds : contains
    battles ||--o| battle_rewards : grants
    players ||--o{ player_quests : tracks
    players ||--o{ refresh_tokens : owns
```

---

## 4. Authentication

### 4.1 users

Lưu thông tin đăng nhập.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | User ID |
| email | VARCHAR(255) | UNIQUE, NOT NULL | Email |
| password_hash | VARCHAR(255) | NOT NULL | Password hash |
| status | VARCHAR(20) | NOT NULL | ACTIVE, BLOCKED |
| created_at | TIMESTAMPTZ | NOT NULL | Creation time |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update |

Password phải được hash bằng Argon2id hoặc thuật toán password hashing phù hợp. Không lưu password dạng plaintext.

### 4.2 refresh_tokens

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Token ID |
| user_id | UUID | FK users.id | Owner |
| token_hash | VARCHAR(255) | NOT NULL | Hashed refresh token |
| expires_at | TIMESTAMPTZ | NOT NULL | Expiration |
| revoked_at | TIMESTAMPTZ | NULL | Revocation |
| created_at | TIMESTAMPTZ | NOT NULL | Creation time |

Index:

- `user_id`
- `expires_at`
- `token_hash` UNIQUE

Chỉ lưu hash của refresh token.

---

## 5. Player

### 5.1 players

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Player ID |
| user_id | UUID | FK users.id, UNIQUE | Account |
| username | VARCHAR(30) | UNIQUE, NOT NULL | In-game name |
| level | INT | NOT NULL, DEFAULT 1 | Player level |
| exp | BIGINT | NOT NULL, DEFAULT 0 | Current EXP |
| civilization_id | UUID | FK civilizations.id, NULL | Selected civilization |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

Rules:

- Một user chỉ có một player trong MVP.
- Level bắt đầu từ 1.
- EXP không được âm.
- Civilization chỉ được chọn một lần trong MVP.
- Khi tạo player, backend tạo city và starter data trong cùng một transaction.

EXP requirement:

`RequiredEXP(level) = ceil(100 * level ^ 1.5)`

EXP vượt ngưỡng được giữ lại. Khi đủ EXP, player tự động lên level.

---

## 6. Civilization

### 6.1 civilizations

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| code | VARCHAR(30) | UNIQUE | ZHONGGUO, PERSIA, ROME, EGYPT |
| name | VARCHAR(100) | NOT NULL | Display name |
| is_active | BOOLEAN | DEFAULT TRUE | Availability |
| config_version | INT | NOT NULL | Config version |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Civilization bonuses được đọc từ Game Config, không lưu trực tiếp từng multiplier ở bảng này.

---

## 7. City

### 7.1 cities

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | City ID |
| player_id | UUID | FK players.id, UNIQUE | Owner |
| name | VARCHAR(100) | NOT NULL | City name |
| map_width | INT | DEFAULT 10 | Grid width |
| map_height | INT | DEFAULT 10 | Grid height |
| last_resource_update_at | TIMESTAMPTZ | NOT NULL | Last production calculation |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

Rules:

- MVP sử dụng map 10x10.
- Một player có một city.
- `last_resource_update_at` dùng để tính sản lượng tài nguyên.
- Không dùng client timestamp để tính sản lượng.

### 7.2 city_tiles

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Tile ID |
| city_id | UUID | FK cities.id | City |
| grid_x | INT | NOT NULL | Grid X |
| grid_y | INT | NOT NULL | Grid Y |
| terrain_type | VARCHAR(30) | NOT NULL | NORMAL, BLOCKED |
| is_buildable | BOOLEAN | DEFAULT TRUE | Buildable |

Unique constraint:

`UNIQUE(city_id, grid_x, grid_y)`

Không lưu screen coordinate. Client tự chuyển đổi grid coordinate sang Isometric coordinate.

---

## 8. Economy

### 8.1 player_resources

Mỗi city có bốn loại tài nguyên.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| city_id | UUID | FK cities.id | City |
| resource_code | VARCHAR(20) | NOT NULL | WOOD, STONE, FOOD, GOLD |
| amount | BIGINT | NOT NULL, DEFAULT 0 | Current balance |
| production_remainder | DECIMAL(18,6) | NOT NULL, DEFAULT 0 | Fractional production |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

Unique constraint:

`UNIQUE(city_id, resource_code)`

Rules:

- `amount >= 0`.
- `production_remainder >= 0`.
- `amount` lưu số nguyên.
- `production_remainder` lưu phần sản lượng chưa đủ một đơn vị.
- Storage capacity được tính từ Town Hall và Warehouse.
- Không lưu capacity như một nguồn dữ liệu độc lập.

Production calculation:

```text
elapsed_seconds = now - last_resource_update_at

raw_production =
    production_per_hour * elapsed_seconds / 3600
    + production_remainder

produced_amount = floor(raw_production)

new_remainder = raw_production - produced_amount

new_amount = min(
    current_amount + produced_amount,
    storage_capacity
)
```

Nếu tài nguyên chạm storage capacity:

- Không cộng thêm tài nguyên.
- Phần sản lượng vượt capacity bị mất.
- Reset production remainder về 0 khi tài nguyên đã đầy.

Nếu capacity giảm xuống thấp hơn amount hiện tại:

- Không xóa tài nguyên.
- Không tạo thêm tài nguyên cho đến khi amount nhỏ hơn capacity.

Offline production tối đa 24 giờ.

### 8.2 resource_ledger

Lưu lịch sử biến động tài nguyên để audit và debug.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Ledger ID |
| city_id | UUID | FK cities.id | City |
| resource_code | VARCHAR(20) | NOT NULL | Resource |
| amount_delta | BIGINT | NOT NULL | Positive/negative |
| balance_after | BIGINT | NOT NULL | Balance after transaction |
| source_type | VARCHAR(30) | NOT NULL | BUILD, TRAIN, BATTLE, QUEST, PRODUCTION |
| source_id | UUID | NULL | Related entity |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Index:

- `(city_id, created_at)`
- `(source_type, source_id)`

Ledger chỉ ghi nhận các biến động thực tế. Không dùng ledger thay thế `player_resources`.

---

## 9. Buildings

### 9.1 buildings

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Building ID |
| city_id | UUID | FK cities.id | City |
| building_code | VARCHAR(30) | NOT NULL | SAWMILL, FARM... |
| level | INT | NOT NULL | 1..5 |
| grid_x | INT | NOT NULL | Top-left X |
| grid_y | INT | NOT NULL | Top-left Y |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

Index:

- `(city_id, building_code)`
- `(city_id, grid_x, grid_y)`

Rules:

- Level từ 1 đến 5.
- Một building chiếm footprint theo Game Config.
- Backend phải kiểm tra toàn bộ footprint trước khi xây dựng.
- Không cho phép hai building overlap.
- Town Hall là building đặc biệt, không thể xây mới.
- Nhiều building cùng loại được phép nếu không vượt giới hạn cấu hình.

### 9.2 construction_queues

Mỗi city chỉ có một construction queue đang hoạt động.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Queue ID |
| city_id | UUID | FK cities.id | City |
| building_id | UUID | FK buildings.id, NULL | Existing building |
| building_code | VARCHAR(30) | NOT NULL | Target building |
| target_level | INT | NOT NULL | Target level |
| grid_x | INT | NOT NULL | Placement X |
| grid_y | INT | NOT NULL | Placement Y |
| status | VARCHAR(20) | NOT NULL | IN_PROGRESS, COMPLETED |
| started_at | TIMESTAMPTZ | NOT NULL | Start |
| completes_at | TIMESTAMPTZ | NOT NULL | Completion |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Partial unique index:

`UNIQUE(city_id) WHERE status = 'IN_PROGRESS'`

Rules:

- Khi xây mới, `building_id` là NULL.
- Khi nâng cấp, `building_id` là ID công trình hiện tại.
- Công trình mới chỉ được insert vào `buildings` khi queue hoàn thành.
- Công trình nâng cấp chỉ tăng level khi queue hoàn thành.
- `completes_at` được tính tại thời điểm bắt đầu.
- Không tính lại thời gian nếu Game Config thay đổi.
- MVP không hỗ trợ hủy hoặc hoàn thành tức thì.

Backend phải kiểm tra queue trước khi trừ tài nguyên.

---

## 10. Army

### 10.1 army_units

Lưu số lượng quân hiện có của city.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| city_id | UUID | FK cities.id | City |
| unit_code | VARCHAR(30) | NOT NULL | INFANTRY, ARCHER, CAVALRY |
| quantity | INT | NOT NULL, DEFAULT 0 | Unit count |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

Unique constraint:

`UNIQUE(city_id, unit_code)`

Rules:

- Quantity không âm.
- Không lưu attack, defense, HP trong bảng này.
- Combat stats lấy từ Game Config.
- Quân sống sót sau battle được giữ lại.
- Không có cơ chế hồi sinh quân đã chết trong MVP.

### 10.2 training_queues

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Queue ID |
| city_id | UUID | FK cities.id | City |
| unit_code | VARCHAR(30) | NOT NULL | Unit |
| quantity | INT | NOT NULL | Training quantity |
| status | VARCHAR(20) | NOT NULL | IN_PROGRESS, COMPLETED |
| started_at | TIMESTAMPTZ | NOT NULL | Start |
| completes_at | TIMESTAMPTZ | NOT NULL | Completion |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Partial unique index:

`UNIQUE(city_id) WHERE status = 'IN_PROGRESS'`

Rules:

- Một city chỉ có một training queue.
- Mỗi order tối đa 100 units.
- Tổng army hiện có và đang training không vượt quá 5,000.
- Units chỉ được cộng vào `army_units` khi queue hoàn thành.
- Chi phí được trừ tại thời điểm bắt đầu.
- Không hỗ trợ hủy queue trong MVP.

---

## 11. Battle

### 11.1 battles

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | Battle ID |
| city_id | UUID | FK cities.id | Attacker city |
| npc_enemy_id | UUID | FK npc_enemies.id | NPC target |
| status | VARCHAR(20) | NOT NULL | COMPLETED |
| result | VARCHAR(20) | NOT NULL | WIN, LOSE, DRAW |
| random_seed | VARCHAR(100) | NOT NULL | Deterministic seed |
| combat_config_version | INT | NOT NULL | Config version |
| total_rounds | INT | NOT NULL | Rounds |
| started_at | TIMESTAMPTZ | NOT NULL | Start |
| completed_at | TIMESTAMPTZ | NOT NULL | Completion |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Index:

- `(city_id, created_at)`
- `(npc_enemy_id, created_at)`

### 11.2 battle_armies

Lưu snapshot army tại thời điểm battle.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| battle_id | UUID | FK battles.id | Battle |
| side | VARCHAR(10) | NOT NULL | ATTACKER, DEFENDER |
| unit_code | VARCHAR(30) | NOT NULL | Unit |
| initial_quantity | INT | NOT NULL | Initial |
| remaining_quantity | INT | NOT NULL | Remaining |
| casualties | INT | NOT NULL | Lost |

Unique constraint:

`UNIQUE(battle_id, side, unit_code)`

### 11.3 battle_rounds

Lưu kết quả từng round để phục vụ battle report.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| battle_id | UUID | FK battles.id | Battle |
| round_number | INT | NOT NULL | Round |
| attacker_state | JSONB | NOT NULL | Attacker snapshot |
| defender_state | JSONB | NOT NULL | Defender snapshot |
| damage_details | JSONB | NOT NULL | Damage details |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Unique constraint:

`UNIQUE(battle_id, round_number)`

### 11.4 battle_rewards

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| battle_id | UUID | FK battles.id, UNIQUE | Battle |
| wood | BIGINT | DEFAULT 0 | Wood reward |
| stone | BIGINT | DEFAULT 0 | Stone reward |
| food | BIGINT | DEFAULT 0 | Food reward |
| gold | BIGINT | DEFAULT 0 | Gold reward |
| exp | BIGINT | DEFAULT 0 | Player EXP |
| claimed_at | TIMESTAMPTZ | NOT NULL | Applied time |

Reward chỉ được áp dụng khi WIN.

Reward application, resource updates, EXP update và battle result phải nằm trong cùng transaction.

Không cho phép claim lại cùng một battle.

### 11.5 field_battles

Một trận người chơi tự chỉ huy. Chỉ được đọc/ghi khi `combat.field.enabled` bật.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| march_id | UUID | FK marches.id, UNIQUE | Đạo quân đang giao chiến |
| city_id | UUID | NOT NULL | Thành của người chơi |
| status | TEXT | DEFAULT 'OPEN' | OPEN, DONE |
| setup | JSONB | NOT NULL | Seed, hai đạo quân và luật: đủ để chạy lại trận |
| state | JSONB | NOT NULL | Trạng thái engine tại `tick` |
| log | JSONB | DEFAULT '[]' | Các lệnh đã nhận |
| tick | INT | DEFAULT 0 | Mốc đã chạy tới |
| outcome | JSONB | NULL | Kết quả khi xong |
| opened_at | TIMESTAMP | NOT NULL | Lúc vào trận |
| deadline_at | TIMESTAMP | NOT NULL | Quá mốc này máy đánh tiếp từ mốc cuối |
| completed_at | TIMESTAMP | NULL | Lúc có kết quả |

Kết thúc trận, cập nhật `field_battles`, ghi `battles` và phần thưởng, và chuyển trạng thái `marches` nằm trong cùng một transaction; việc giành quyền dựa trên `marches.status` (`ENGAGED` → `FIGHTING`).

---

## 12. NPC World

### 11.6 live_battles

Một chiến sự hoặc cuộc công thành đánh trực tiếp. Chỉ được đọc/ghi khi `combat.live.enabled` bật.

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| war_id | UUID | FK zone_wars.id, UNIQUE | Chiến sự đang đánh |
| status | TEXT | DEFAULT 'OPEN' | OPEN, DONE |
| setup | JSONB | NOT NULL | Seed, các đạo quân lúc khai chiến (mỗi đạo có `owner` là id đạo quân), quân trấn giữ, tháp và trung tâm, luật |
| state | JSONB | NOT NULL | Trạng thái engine tại `tick`, gồm cả quân đến sau |
| log | JSONB | DEFAULT '[]' | Mọi lệnh đã áp dụng theo tick, gồm JOIN và COMMAND của máy chủ |
| tick | INT | DEFAULT 0 | Tick đã lưu gần nhất |
| outcome | JSONB | | Kết quả khi xong |
| opened_at | TIMESTAMP | NOT NULL | Lúc khai chiến; đồng hồ trận tính từ đây |
| ends_at | TIMESTAMP | NOT NULL | Hết giờ |
| completed_at | TIMESTAMP | | |

`zone_wars.status` có thêm giá trị `LIVE` trong lúc trận đang đánh.

### 12.1 npc_enemies

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | NPC ID |
| code | VARCHAR(50) | UNIQUE | NPC code |
| name | VARCHAR(100) | NOT NULL | Display name |
| level | INT | NOT NULL | NPC level |
| composition | JSONB | NOT NULL | Unit composition |
| rewards | JSONB | NOT NULL | Reward configuration |
| is_active | BOOLEAN | DEFAULT TRUE | Availability |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| updated_at | TIMESTAMPTZ | NOT NULL | Updated |

NPC composition và rewards là data-driven.

Không tạo NPC mặc định khi chưa có dữ liệu cân bằng được duyệt.

---

## 13. Quest

### 13.1 player_quests

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| player_id | UUID | FK players.id | Player |
| quest_code | VARCHAR(50) | NOT NULL | Quest code |
| status | VARCHAR(20) | NOT NULL | ACTIVE, COMPLETED, CLAIMED |
| progress | JSONB | NOT NULL | Current progress |
| completed_at | TIMESTAMPTZ | NULL | Completion |
| claimed_at | TIMESTAMPTZ | NULL | Claim |
| created_at | TIMESTAMPTZ | NOT NULL | Created |

Unique constraint:

`UNIQUE(player_id, quest_code)`

Quest definitions lấy từ Game Config.

Progress được cập nhật bởi backend sau các gameplay event.

Reward chỉ được claim một lần.

---

## 14. Game Config Version

### 14.1 game_config_versions

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| version | INT | UNIQUE, NOT NULL | Config version |
| config | JSONB | NOT NULL | Full configuration |
| checksum | VARCHAR(128) | NOT NULL | Config checksum |
| status | VARCHAR(20) | NOT NULL | DRAFT, ACTIVE, ARCHIVED |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| activated_at | TIMESTAMPTZ | NULL | Activation |

Rules:

- Mỗi lần thay đổi gameplay config phải tạo version mới.
- Chỉ một version được ACTIVE tại một thời điểm.
- Battle lưu `combat_config_version`.
- Construction và training lưu `completes_at` đã tính tại thời điểm bắt đầu.
- Không cập nhật ngược các queue đang chạy khi config thay đổi.

---

## 15. Idempotency

### 15.1 idempotency_keys

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | UUID | PK | ID |
| player_id | UUID | FK players.id | Player |
| idempotency_key | VARCHAR(100) | NOT NULL | Client key |
| operation_type | VARCHAR(50) | NOT NULL | BUILD, TRAIN, BATTLE |
| response_payload | JSONB | NULL | Stored response |
| created_at | TIMESTAMPTZ | NOT NULL | Created |
| expires_at | TIMESTAMPTZ | NOT NULL | Expiration |

Unique constraint:

`UNIQUE(player_id, idempotency_key)`

Dùng để chống việc client retry làm trừ tài nguyên hoặc tạo battle nhiều lần.

---

## 16. Critical Transaction Rules

### 16.1 Start construction

Trong một transaction:

1. Lock city/resource rows cần thiết.
2. Tính production đến thời điểm hiện tại.
3. Kiểm tra construction queue.
4. Kiểm tra prerequisite.
5. Kiểm tra vị trí và footprint.
6. Kiểm tra tài nguyên.
7. Trừ tài nguyên.
8. Ghi resource ledger.
9. Tạo construction queue.
10. Lưu idempotency response.

Nếu bất kỳ bước nào thất bại, rollback toàn bộ transaction.

### 16.2 Start training

Trong một transaction:

1. Lock city/resource rows.
2. Tính production.
3. Kiểm tra training queue.
4. Kiểm tra training building.
5. Kiểm tra quantity <= 100.
6. Kiểm tra army capacity bao gồm quân đang training.
7. Kiểm tra tài nguyên.
8. Trừ tài nguyên.
9. Ghi resource ledger.
10. Tạo training queue.

### 16.3 Complete construction/training

Backend kiểm tra queue có `completes_at <= now()`.

Không sử dụng client countdown để quyết định hoàn thành.

Completion phải idempotent. Không cộng quân hoặc tạo building hai lần.

### 16.4 Resolve battle

Trong một transaction:

1. Lock city và army rows.
2. Kiểm tra army quantity.
3. Kiểm tra NPC còn khả dụng.
4. Tạo random seed.
5. Đọc combat config version.
6. Simulate battle ở server.
7. Cập nhật army casualties.
8. Tạo battle record và snapshots.
9. Nếu WIN, áp dụng rewards và EXP.
10. Ghi resource ledger.
11. Commit transaction.

Không được để trạng thái trừ quân nhưng chưa lưu battle result hoặc ngược lại.

---

## 17. Index and Constraint Summary

| Table | Index / Constraint |
|---|---|
| users | UNIQUE(email) |
| players | UNIQUE(user_id), UNIQUE(username) |
| cities | UNIQUE(player_id) |
| city_tiles | UNIQUE(city_id, grid_x, grid_y) |
| player_resources | UNIQUE(city_id, resource_code) |
| buildings | INDEX(city_id, building_code) |
| construction_queues | Partial UNIQUE active queue per city |
| army_units | UNIQUE(city_id, unit_code) |
| training_queues | Partial UNIQUE active queue per city |
| battles | INDEX(city_id, created_at) |
| battle_armies | UNIQUE(battle_id, side, unit_code) |
| battle_rounds | UNIQUE(battle_id, round_number) |
| battle_rewards | UNIQUE(battle_id) |
| npc_enemies | UNIQUE(code) |
| player_quests | UNIQUE(player_id, quest_code) |
| game_config_versions | UNIQUE(version) |
| idempotency_keys | UNIQUE(player_id, idempotency_key) |

---

## 18. Data Types and Precision

- Resource balances: BIGINT.
- Unit quantity: INT.
- Player EXP: BIGINT.
- Production remainder: DECIMAL(18,6).
- Config multipliers: JSON number or DECIMAL.
- Timestamps: TIMESTAMPTZ.
- Battle snapshots and flexible progress: JSONB.

Không sử dụng floating point để lưu số dư tài nguyên.

Khi tính production, sử dụng decimal arithmetic hoặc thư viện decimal phù hợp.

---

## 19. MVP Database Constraints

Không triển khai trong MVP:

- Alliance/guild.
- Real-time PvP.
- Player trading.
- Auction house.
- Premium currency.
- Payment transaction.
- Chat.
- Multiple cities per player.
- Multiple construction/training queues.
- Unit equipment and hero systems.

---

## 20. Implementation Checklist

- [ ] Prisma schema cho toàn bộ MVP tables.
- [ ] Foreign keys và unique constraints.
- [ ] Partial unique indexes cho construction/training queues.
- [ ] Seed civilization data.
- [ ] Seed initial city and starter buildings.
- [ ] Seed four resource records.
- [ ] Seed initial army records.
- [ ] Seed Game Config version.
- [ ] Resource production transaction.
- [ ] Construction transaction.
- [ ] Training transaction.
- [ ] Battle transaction.
- [ ] Idempotency middleware/service.
- [ ] Unit tests cho production, capacity, cost, duration và combat.
- [ ] Integration tests cho rollback và concurrent requests.

**Definition of Done:** Database migration, seed data, transaction logic, constraints và tests phải chạy thành công trước khi kết nối đầy đủ gameplay UI.