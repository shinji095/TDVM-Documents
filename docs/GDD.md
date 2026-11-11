# PROJECT CIVILIZATION
# GAME DESIGN DOCUMENT (GDD)

- **Version:** 1.0
- **Status:** MVP Baseline – Ready for Implementation
- **Platform:** Web Browser
- **Genre:** City Building / Strategy
- **Visual Style:** 2D Isometric
- **Battle:** Auto Battle
- **Frontend:** Phaser 3 + TypeScript
- **Backend:** NestJS + TypeScript
- **Database:** PostgreSQL + Prisma
- **Related documents:** `ARCHITECTURE.md`, `DATABASE.md`, `PROGRESSION_RULES.md`

---

# 1. Game Overview

## 1.1. Product vision

Project Civilization là game chiến thuật xây dựng và phát triển thành phố, lấy cảm hứng từ dòng game chiến thuật xây dựng đế chế thời kỳ 2010–2011.

Người chơi bắt đầu với một thành phố nhỏ, lựa chọn nền văn minh, thu thập tài nguyên, xây dựng công trình, huấn luyện quân đội và chiến đấu với NPC để mở rộng sức mạnh.

Trọng tâm MVP là vòng lặp gameplay:

```text
Login
  ↓
Select Civilization
  ↓
Manage City
  ↓
Collect Resources
  ↓
Build / Upgrade Buildings
  ↓
Train Army
  ↓
Fight NPC
  ↓
Receive Rewards
  ↓
Progress
  ↺
```

## 1.2. Design pillars

1. **Easy to understand:** Người chơi dễ hiểu tài nguyên, công trình và quân đội.
2. **Meaningful progression:** Mỗi lần nâng cấp đều mang lại lợi ích rõ ràng.
3. **Strategic decisions:** Người chơi phải lựa chọn cách đầu tư tài nguyên và đội quân.
4. **Short sessions, long progression:** Có thể chơi vài phút mỗi lần nhưng vẫn phát triển theo thời gian.
5. **Fair gameplay:** Server kiểm soát toàn bộ kết quả và tài nguyên.

## 1.3. MVP scope

### In scope

- Đăng ký, đăng nhập.
- Chọn civilization.
- Quản lý thành phố.
- Bản đồ Isometric 10x10.
- Thu thập và sản xuất tài nguyên.
- Xây dựng và nâng cấp công trình.
- Huấn luyện quân.
- Auto battle với NPC.
- Battle report.
- Nhận phần thưởng.
- Nhiệm vụ cơ bản.
- Bản đồ thế giới ở mức đơn giản.

### Out of scope

- Realtime PvP.
- Alliance / Guild.
- Guild war.
- Realtime chat.
- Gacha.
- Payment.
- Auction.
- Multiplayer realtime.
- Mobile application.

---

# 2. Core Game Rules

## 2.1. Player progression

Mỗi tài khoản có một player và một thành phố trong MVP.

Thông tin player:

- Level.
- Experience.
- Civilization.
- City.
- Quest progress.

Player nhận EXP thông qua nhiệm vụ và chiến đấu.

Công thức EXP để lên level:

```text
RequiredEXP(level) = 100 * level ^ 1.5
```

Làm tròn lên số nguyên gần nhất.

Ví dụ:

| Current level | EXP required |
|---:|---:|
| 1 | 100 |
| 2 | 283 |
| 3 | 520 |
| 4 | 800 |
| 5 | 1,119 |
| 10 | 3,162 |

EXP vượt ngưỡng được giữ lại. Khi đạt ngưỡng, player tự động lên level.

MVP chưa sử dụng level để trực tiếp tăng chỉ số quân đội. Level chủ yếu phục vụ tiến trình và mở khóa nội dung.

## 2.2. Server time

- Tất cả thời gian gameplay được tính theo UTC.
- Backend sử dụng thời gian server.
- Client chỉ hiển thị countdown.
- Không sử dụng thời gian thiết bị người chơi để xác định hoàn thành.
- Các hành động thay đổi tài nguyên phải tính sản lượng đến thời điểm xử lý request trước khi áp dụng chi phí.

---

# 3. Civilizations

MVP có bốn nền văn minh.

| Code | Civilization | Gameplay identity | Bonus |
|---|---|---|---|
| ZHONGGUO | Trung Thổ | Phát triển kinh tế và xây dựng | Construction time -5% |
| PERSIA | Ba Tư | Kinh tế và thương mại | Gold production +10% |
| ROME | Roman | Sức mạnh quân đội | Infantry attack +5% |
| EGYPT | Ai Cập | Nông nghiệp và hậu cần | Food production +10% |

### 3.1. Bonus rules

- Mỗi player chỉ được chọn một civilization.
- Không thể đổi civilization trong MVP.
- Bonus chỉ áp dụng cho thành phố thuộc player đó.
- Bonus được tính ở server.
- Bonus không cộng dồn nếu người chơi gửi dữ liệu giả từ client.

### 3.2. Formula

Ví dụ sản lượng gỗ:

```text
FinalProduction =
    BaseProduction
    * BuildingLevelMultiplier
    * CivilizationMultiplier
```

Ví dụ thời gian xây dựng:

```text
FinalConstructionTime =
    BaseConstructionTime
    * LevelTimeMultiplier
    * CivilizationMultiplier
```

Với Trung Thổ:

```text
CivilizationMultiplier = 0.95
```

Với Ba Tư khi sản xuất vàng:

```text
CivilizationMultiplier = 1.10
```

---

# 4. Resources & Economy

## 4.1. Resource types

Game có bốn loại tài nguyên.

| Resource | Code | Main usage |
|---|---|---|
| Wood | WOOD | Xây dựng, huấn luyện cung thủ/kỵ binh |
| Stone | STONE | Xây dựng, nâng cấp |
| Food | FOOD | Huấn luyện và duy trì quân đội nếu có áp dụng sau này |
| Gold | GOLD | Xây dựng, huấn luyện, các hoạt động đặc biệt |

MVP không có cơ chế tiêu thụ Food liên tục để nuôi quân.

## 4.2. Initial resources

Khi khởi tạo thành phố:

| Resource | Initial amount |
|---|---:|
| Wood | 1,000 |
| Stone | 1,000 |
| Food | 1,000 |
| Gold | 1,000 |

Các giá trị này được cấp một lần khi tạo city.

## 4.3. Resource production buildings

Mỗi loại tài nguyên có một công trình sản xuất chính.

| Building | Resource | Level 1 production |
|---|---|---:|
| Sawmill | Wood | 60/hour |
| Quarry | Stone | 45/hour |
| Farm | Food | 75/hour |
| Gold Mine | Gold | 20/hour |

### 4.3.1. Production formula

Sản lượng theo giờ của một công trình:

```text
ProductionPerHour(level) =
    BaseProductionPerHour
    * 1.5 ^ (level - 1)
```

Sản lượng thực tế:

```text
FinalProductionPerHour =
    ProductionPerHour(level)
    * CivilizationMultiplier
```

Ví dụ:

Sawmill level 3:

```text
BaseProduction = 60
LevelMultiplier = 1.5 ^ 2 = 2.25

ProductionPerHour = 60 * 2.25
                  = 135 Wood/hour
```

Nếu thuộc Trung Thổ, sản lượng vẫn là 135 Wood/hour vì bonus của Trung Thổ áp dụng cho thời gian xây dựng, không áp dụng cho sản xuất gỗ.

### 4.3.2. Production table

| Level | Wood/hour | Stone/hour | Food/hour | Gold/hour |
|---:|---:|---:|---:|---:|
| 1 | 60 | 45 | 75 | 20 |
| 2 | 90 | 67.5 | 112.5 | 30 |
| 3 | 135 | 101.25 | 168.75 | 45 |
| 4 | 202.5 | 151.875 | 253.125 | 67.5 |
| 5 | 303.75 | 227.8125 | 379.6875 | 101.25 |

Backend giữ độ chính xác thập phân trong quá trình tính toán. Khi hiển thị, frontend có thể làm tròn số nguyên.

### 4.3.3. Multiple production buildings

Nếu một city có nhiều công trình cùng sản xuất một resource:

```text
TotalProductionPerHour =
    Sum(BuildingProductionPerHour)
```

Ví dụ:

- Sawmill level 1: 60 Wood/hour.
- Sawmill level 2: 90 Wood/hour.

Tổng sản lượng:

```text
60 + 90 = 150 Wood/hour
```

MVP cho phép nhiều công trình cùng loại nhưng số lượng tối đa cần tuân theo giới hạn building configuration. Giá trị khởi tạo đề xuất là tối đa 3 công trình cùng loại.

## 4.4. Resource collection and offline production

Tài nguyên được tính theo thời gian thực khi người chơi truy cập hoặc thực hiện hành động.

```text
ElapsedSeconds =
    CurrentServerTime - LastUpdatedAt

ElapsedHours =
    min(ElapsedSeconds / 3600, OfflineCapHours)

ProducedAmount =
    ProductionPerHour * ElapsedHours
```

Sau đó:

```text
NewAmount =
    min(
        CurrentAmount + ProducedAmount,
        StorageCapacity
    )
```

### Offline cap

```text
OfflineCapHours = 24
```

Người chơi offline tối đa 24 giờ vẫn được tích lũy sản lượng.

Nếu offline lâu hơn 24 giờ, chỉ tính tối đa 24 giờ sản xuất.

### Fractional production

Do sản lượng có thể là số thập phân, backend phải tránh mất phần lẻ sau mỗi lần cập nhật.

Thiết kế:

- Lưu số dư resource dưới dạng số nguyên.
- Lưu phần sản lượng lẻ trong `production_remainder`.
- Sử dụng kiểu `DECIMAL` hoặc `NUMERIC` trong PostgreSQL.
- Không làm tròn phần lẻ về 0 sau mỗi request.

Ví dụ:

```text
Production = 20.5/hour
Elapsed = 30 minutes

Produced = 10.25

Amount increase = 10
Remainder = 0.25
```

Lần tính tiếp theo phải cộng tiếp phần dư này.

### Collection behavior

MVP sử dụng cơ chế tự động cộng sản lượng vào resource balance khi backend tính toán.

Không cần nút Collect riêng cho từng công trình.

Frontend có thể hiển thị:

- Sản lượng mỗi giờ.
- Tài nguyên hiện có.
- Dung lượng kho.
- Countdown hoặc thời gian tích lũy tiếp theo.

## 4.5. Storage capacity

### Base storage

Town Hall cung cấp:

```text
BaseStorageCapacity = 3,000 per resource
```

### Warehouse

Mỗi Warehouse cung cấp thêm:

```text
WarehouseCapacityPerLevel = 5,000 per resource
```

Công thức:

```text
StorageCapacity =
    3,000
    + Sum(WarehouseLevel * 5,000)
```

Ví dụ:

| Warehouse | Capacity per resource |
|---|---:|
| Không có Warehouse | 3,000 |
| Warehouse level 1 | 8,000 |
| Warehouse level 2 | 13,000 |
| Warehouse level 3 | 18,000 |
| Warehouse level 4 | 23,000 |
| Warehouse level 5 | 28,000 |

Nếu có nhiều Warehouse, capacity được cộng dồn.

### Storage rules

- Mỗi resource có giới hạn kho riêng.
- Khi đạt giới hạn, sản lượng mới không được cộng.
- Không tự động chuyển phần sản lượng bị mất sang thời gian sau.
- Nâng cấp Warehouse không làm thay đổi số lượng tài nguyên đang có.
- Khi capacity giảm do thay đổi công trình hoặc cấu hình, số dư hiện tại không bị xóa; sản xuất bị dừng cho đến khi số dư thấp hơn capacity.

---

# 5. City & Map

## 5.1. City map

- Kích thước ban đầu: 10x10 tiles.
- Phong cách: 2D Isometric.
- Grid coordinate: `(x, y)`.
- Tọa độ lưu ở database là grid coordinate.
- Screen coordinate chỉ dùng để render.

## 5.2. Building placement

Một công trình có:

- Building type.
- Grid X.
- Grid Y.
- Footprint width.
- Footprint height.
- Level.
- Status.

Quy tắc:

1. Không được xây ngoài bản đồ.
2. Không được xây trên tile không buildable.
3. Không được chồng lấn footprint.
4. Không được xây đè lên Town Hall.
5. Công trình phải đáp ứng điều kiện mở khóa.
6. Server kiểm tra placement trước khi trừ tài nguyên.

### Footprint

| Building | Footprint |
|---|---|
| Town Hall | 2x2 |
| Sawmill | 1x1 |
| Quarry | 1x1 |
| Farm | 1x1 |
| Gold Mine | 1x1 |
| Barracks | 2x2 |
| Archery Range | 2x2 |
| Stable | 2x2 |
| Warehouse | 1x1 |

MVP không hỗ trợ xoay footprint.

## 5.3. Starter city

Khi người chơi bắt đầu:

| Building | Level | Initial status |
|---|---:|---|
| Town Hall | 1 | Completed |
| Sawmill | 1 | Completed |
| Farm | 1 | Completed |
| Barracks | 1 | Completed |
| Warehouse | 1 | Completed |

Người chơi cần tự xây Quarry, Gold Mine, Archery Range và Stable.

Starter buildings được cấp miễn phí, không trừ tài nguyên ban đầu.

---

# 6. Building System

## 6.1. Building levels

MVP giới hạn:

```text
Minimum level = 1
Maximum level = 5
```

Level 0 tương đương chưa xây dựng.

Mỗi công trình có:

- Construction cost.
- Construction duration.
- Level requirement.
- Building prerequisite.
- Production bonus hoặc chức năng riêng.

## 6.2. Building cost formula

Chi phí được tính theo level mục tiêu.

```text
Cost(level) =
    BaseCost
    * 1.6 ^ (level - 1)
```

Quy tắc làm tròn:

```text
FinalCost = ceil(Cost / 10) * 10
```

Chi phí được tính riêng theo từng loại tài nguyên.

### Base construction cost

Các số dưới đây là chi phí để xây mới công trình level 1.

| Building | Wood | Stone | Food | Gold |
|---|---:|---:|---:|---:|
| Town Hall | 0 | 0 | 0 | 0 |
| Sawmill | 150 | 50 | 0 | 20 |
| Quarry | 150 | 100 | 0 | 20 |
| Farm | 100 | 50 | 0 | 20 |
| Gold Mine | 200 | 150 | 0 | 100 |
| Barracks | 200 | 150 | 100 | 50 |
| Archery Range | 250 | 150 | 100 | 75 |
| Stable | 300 | 250 | 150 | 100 |
| Warehouse | 200 | 200 | 0 | 50 |

Town Hall không thể xây mới trong MVP. Đây là công trình cố định khi khởi tạo city.

### Example

Sawmill level 1 → level 2:

```text
Wood:
150 * 1.6 = 240

Stone:
50 * 1.6 = 80

Gold:
20 * 1.6 = 32
```

Sawmill level 1 construction cost:

```text
150 Wood
50 Stone
20 Gold
```

Sawmill level 2 upgrade cost:

```text
240 Wood
80 Stone
40 Gold
```

Gold được làm tròn lên bội số 10.

## 6.3. Construction time formula

```text
ConstructionTime(level) =
    BaseTime
    * 1.5 ^ (level - 1)
```

Trong đó level là level mục tiêu.

Thời gian được làm tròn lên giây nguyên.

### Base construction duration

| Building | Level 1 base duration |
|---|---:|
| Sawmill | 60 seconds |
| Quarry | 90 seconds |
| Farm | 60 seconds |
| Gold Mine | 180 seconds |
| Barracks | 180 seconds |
| Archery Range | 240 seconds |
| Stable | 300 seconds |
| Warehouse | 120 seconds |

Town Hall không thể xây mới trong MVP.

### Level duration table

| Target level | Multiplier |
|---:|---:|
| 1 | 1.000 |
| 2 | 1.500 |
| 3 | 2.250 |
| 4 | 3.375 |
| 5 | 5.063 |

Ví dụ:

Warehouse level 3:

```text
BaseTime = 120 seconds
Multiplier = 2.25

Duration = 270 seconds
```

### Civilization bonus

Trung Thổ giảm 5% thời gian xây dựng:

```text
FinalDuration =
    BaseDuration * 0.95
```

Làm tròn lên giây nguyên.

Không cộng dồn thêm bonus xây dựng khác trong MVP.

## 6.4. Building prerequisites

| Building | Requirement |
|---|---|
| Sawmill | Town Hall level 1 |
| Quarry | Town Hall level 1 |
| Farm | Town Hall level 1 |
| Gold Mine | Town Hall level 2 |
| Barracks | Town Hall level 1 |
| Archery Range | Town Hall level 2, Barracks level 1 |
| Stable | Town Hall level 3, Barracks level 2 |
| Warehouse | Town Hall level 1 |

### Town Hall upgrades

Town Hall có thể nâng cấp từ level 1 đến level 5.

Town Hall level là điều kiện mở khóa:

| Town Hall level | Unlock |
|---:|---|
| 1 | Sawmill, Quarry, Farm, Barracks, Warehouse |
| 2 | Gold Mine, Archery Range |
| 3 | Stable |
| 4 | Higher building level progression |
| 5 | Maximum MVP progression |

Town Hall không có sản lượng tài nguyên.

### Town Hall upgrade base cost

| Target level | Wood | Stone | Food | Gold |
|---:|---:|---:|---:|---:|
| 2 | 500 | 500 | 200 | 200 |
| 3 | 1,000 | 1,000 | 500 | 500 |
| 4 | 2,000 | 2,000 | 1,000 | 1,000 |
| 5 | 4,000 | 4,000 | 2,000 | 2,000 |

### Town Hall upgrade duration

| Target level | Duration |
|---:|---:|
| 2 | 10 minutes |
| 3 | 30 minutes |
| 4 | 90 minutes |
| 5 | 180 minutes |

Town Hall upgrade cost and duration use fixed values in this table, not the generic building formula.

## 6.5. Construction queue

MVP:

```text
1 active construction queue per city
```

Rules:

- Chỉ có một công trình được xây hoặc nâng cấp tại một thời điểm.
- Người chơi không thể bắt đầu công trình khác khi queue đang bận.
- Không có premium queue trong MVP.
- Không có instant finish.
- Không có gem hoặc payment để tăng tốc.

### Construction lifecycle

```text
STARTED
  ↓
IN_PROGRESS
  ↓
COMPLETED
```

Nếu hủy:

```text
IN_PROGRESS
  ↓
CANCELLED
```

### Cancellation rule

MVP không hỗ trợ hủy xây dựng.

Lý do: tránh thêm logic hoàn tài nguyên và các trường hợp exploit trong phiên bản đầu tiên.

## 6.6. Building completion

Khi `endsAt <= serverNow`:

- Backend xác định construction đã hoàn thành.
- Building level được cập nhật.
- Building status chuyển thành ACTIVE.
- Queue status chuyển thành COMPLETED.
- Công trình bắt đầu có hiệu lực sản xuất hoặc chức năng mới.

Client không được tự cập nhật trạng thái hoàn thành.

---

# 7. Army & Training System

## 7.1. Unit types

MVP có ba loại quân:

| Unit | Class | Role |
|---|---|---|
| Infantry | INFANTRY | Cận chiến, chống Cavalry |
| Archer | RANGED | Tầm xa, chống Infantry |
| Cavalry | CAVALRY | Cơ động, chống Archer |

## 7.2. Unit base stats

Các chỉ số là baseline ở level 1.

| Unit | HP | Attack | Defense |
|---|---:|---:|---:|
| Infantry | 100 | 20 | 15 |
| Archer | 60 | 25 | 5 |
| Cavalry | 150 | 30 | 10 |

MVP chưa có unit level riêng. Chỉ số được nâng cấp thông qua civilization bonus và các hệ thống nghiên cứu nếu được bổ sung sau này.

## 7.3. Training buildings

| Unit | Required building |
|---|---|
| Infantry | Barracks |
| Archer | Archery Range |
| Cavalry | Stable |

Điều kiện:

- Công trình phải ở trạng thái ACTIVE.
- Công trình phải đạt level tối thiểu 1.
- Không thể huấn luyện nếu thiếu tài nguyên.
- Không thể huấn luyện nếu vượt giới hạn queue.

## 7.4. Training cost

Chi phí cho một đơn vị quân:

| Unit | Wood | Stone | Food | Gold |
|---|---:|---:|---:|---:|
| Infantry | 0 | 0 | 20 | 5 |
| Archer | 5 | 0 | 25 | 8 |
| Cavalry | 15 | 0 | 40 | 15 |

Tổng chi phí:

```text
TotalTrainingCost =
    UnitCost * Quantity
```

Không có chi phí Stone cho huấn luyện trong MVP.

## 7.5. Training duration

| Unit | Time per unit |
|---|---:|
| Infantry | 30 seconds |
| Archer | 45 seconds |
| Cavalry | 90 seconds |

Công thức:

```text
TrainingDuration =
    BaseTrainingTime * Quantity
```

Ví dụ:

Huấn luyện 20 Infantry:

```text
30 * 20 = 600 seconds
```

Tổng thời gian: 10 phút.

MVP chưa có training speed bonus theo civilization hoặc building level.

## 7.6. Training queue

MVP:

```text
1 active training queue per city
Maximum 100 units per training order
```

Rules:

- Mỗi lần chỉ được tạo một training order đang chạy.
- Người chơi phải đợi order hiện tại hoàn thành trước khi tạo order tiếp theo.
- Không tự động xếp hàng nhiều loại quân.
- Khi hoàn thành, quân được cộng vào `player_armies`.
- Quân không được cộng trước thời điểm hoàn thành.
- Không có cơ chế hủy huấn luyện trong MVP.

## 7.7. Army storage

MVP giới hạn tổng số quân hiện có:

```text
Maximum army size = 5,000 units per city
```

Tổng số quân:

```text
TotalArmy =
    Infantry + Archer + Cavalry
```

Không được bắt đầu huấn luyện nếu:

```text
CurrentArmy + QueuedTraining > 5,000
```

Nếu giới hạn này được thay đổi sau này, phải kiểm tra cả quân đang có và quân trong queue.

---

# 8. Battle System

## 8.1. Battle overview

Battle là auto battle do server tính toán.

Người chơi:

1. Chọn NPC.
2. Chọn số lượng quân tham chiến theo từng loại.
3. Xác nhận tấn công.
4. Server kiểm tra quân và điều kiện.
5. Server chạy combat simulation.
6. Server lưu kết quả.
7. Server trừ quân bị tổn thất.
8. Server cộng phần thưởng nếu đủ điều kiện.

Client chỉ nhận battle result và hiển thị animation/report.

## 8.2. Counter system

MVP sử dụng vòng khắc chế:

```text
Foot > Pike > Cavalry > Foot, Cavalry > Archer > Foot (see PROGRESSION_RULES.md)
```

Hệ số:

| Attacker | Defender | Multiplier |
|---|---|---:|
| Foot | Pike | 1.25 |
| Pike | Cavalry | 1.25 |
| Cavalry | Foot, Archer | 1.25 |
| Archer | Foot | 1.25 |
| Foot | Cavalry, Archer | 0.80 |
| Pike | Foot | 0.80 |
| Archer | Cavalry | 0.80 |
| Cavalry | Pike | 0.80 |
| Còn lại | | 1.00 |

Hệ số áp dụng vào damage gây ra.

Ví dụ:

Pike tấn công Cavalry:

```text
DamageMultiplier = 1.25
```

Cavalry tấn công Infantry:

```text
DamageMultiplier = 0.80
```

## 8.3. Combat rounds

> Superseded: battles are now fought on a field in `packages/battle-engine` (ticks, positions, orders), commanded by the player or by the computer. The round model below is the original MVP design and is no longer in the code.

Một trận đấu có tối đa:

```text
MaximumRounds = 10
```

Mỗi round:

1. Tính lực tấn công của từng nhóm quân.
2. Tính damage dựa trên counter multiplier.
3. Phân bổ damage vào nhóm quân mục tiêu theo target priority.
4. Tính số quân bị tiêu diệt.
5. Áp dụng tổn thất đồng thời cho hai bên.
6. Kiểm tra điều kiện kết thúc.

Damage được tính dựa trên trạng thái quân ở đầu round. Không cho phép bên tấn công được hưởng lợi từ việc đối thủ đã mất quân giữa round đó.

## 8.4. Damage formula

Đối với một nhóm quân tấn công:

```text
RawDamage =
    AttackerQuantity
    * AttackerAttack
    * CounterMultiplier
    * RandomFactor
```

Damage sau phòng thủ:

```text
FinalDamage =
    RawDamage
    * 100
    / (100 + TargetDefense)
```

Random factor:

```text
RandomFactor = 0.90 to 1.10
```

Random factor được tạo từ server-side deterministic random generator sử dụng `random_seed` của battle.

Mục tiêu là cùng một seed và cùng input sẽ cho kết quả có thể tái lập.

## 8.5. Target priority

Để giảm độ phức tạp cho MVP, mỗi nhóm quân ưu tiên tấn công nhóm quân có lợi thế khắc chế:

| Attacker | First target | Second target | Third target |
|---|---|---|---|
| Infantry | Cavalry | Infantry | Archer |
| Archer | Infantry | Archer | Cavalry |
| Cavalry | Archer | Cavalry | Infantry |

Nếu nhóm mục tiêu ưu tiên đã bị tiêu diệt, damage chuyển sang nhóm tiếp theo.

Nếu tất cả nhóm quân bên kia đã bị tiêu diệt, phần damage dư không có tác dụng.

## 8.6. Casualty calculation

Đối với nhóm quân mục tiêu:

```text
Casualties =
    floor(EffectiveDamage / TargetUnitHP)
```

Giới hạn:

```text
Casualties <= CurrentTargetQuantity
```

Nếu damage chưa đủ tiêu diệt một đơn vị, phần damage còn dư được giữ lại trong round để tiếp tục phân bổ theo quy tắc combat engine.

Để tránh sai lệch do chia nhỏ damage, combat engine phải giữ damage dưới dạng số thập phân trong quá trình mô phỏng; chỉ chốt số quân sống sót sau khi hoàn tất round.

Không làm tròn damage sau từng phép tính trung gian.

## 8.7. Battle termination

Battle kết thúc khi:

- Một bên không còn quân; hoặc
- Đã chạy đủ 10 rounds.

Kết quả:

| Condition | Result |
|---|---|
| Attacker còn quân, defender hết quân | WIN |
| Attacker hết quân, defender còn quân | LOSE |
| Cả hai hết quân cùng round | DRAW |
| Hết 10 rounds, hai bên đều còn quân | So sánh remaining power |

Remaining power:

```text
RemainingPower =
    Sum(
        UnitQuantity
        * (Attack + Defense)
        * UnitHP
    )
```

Bên có remaining power lớn hơn thắng. Nếu bằng nhau thì DRAW.

## 8.8. Attacker losses

- Quân bị tiêu diệt sẽ bị trừ khỏi player army.
- Quân sống sót được giữ lại.
- Không có cơ chế hồi sinh tự động.
- Không có healing trong MVP.

## 8.9. NPC losses

NPC là nội dung PvE có thể chơi lại.

- NPC không giữ tổn thất vĩnh viễn trong MVP.
- Sau mỗi trận, NPC được reset về đội quân cấu hình ban đầu.
- NPC có thể bị giới hạn số lần tấn công hoặc cooldown nếu cần trong giai đoạn cân bằng sau.

## 8.10. Battle rewards

Phần thưởng được cấu hình theo NPC.

MVP sử dụng:

- Wood.
- Stone.
- Food.
- Gold.
- EXP.

Ví dụ cấu hình:

```json
{
  "resources": {
    "WOOD": 100,
    "STONE": 50,
    "FOOD": 100,
    "GOLD": 25
  },
  "experience": 50
}
```

Đây là reward sample để seed NPC thử nghiệm.

Rules:

- Chỉ WIN mới nhận reward.
- LOSE và DRAW không nhận reward.
- Reward phải được cộng trong cùng transaction với việc ghi battle result.
- Không được nhận thưởng hai lần cho cùng một battle.
- Nếu kho gần đầy, phần thưởng được cộng đến capacity; phần vượt capacity bị mất.
- Không có cơ chế chuyển reward thành tiền hoặc vật phẩm khác trong MVP.

---

# 9. NPC & World Map

## 9.1. NPC levels

MVP có 5 mức NPC để kiểm tra progression.

| NPC level | Suggested difficulty |
|---:|---|
| 1 | Very Easy |
| 2 | Easy |
| 3 | Normal |
| 4 | Hard |
| 5 | Very Hard |

NPC configuration phải lưu:

- Level.
- Unit composition.
- Reward.
- EXP.
- Availability.
- Optional cooldown.

## 9.2. World map

MVP sử dụng world map đơn giản:

- Hiển thị các NPC.
- Chọn NPC để mở thông tin.
- Hiển thị đội quân ước tính hoặc thông tin được phép công khai.
- Cho phép tấn công NPC.

Không cần lưu tọa độ địa lý phức tạp hoặc mô phỏng đường đi trong MVP.

---

# 10. Quest System

MVP có nhiệm vụ cơ bản theo tiến trình.

Các nhóm nhiệm vụ:

- Build building.
- Upgrade building.
- Collect resource.
- Train army.
- Defeat NPC.
- Reach player level.

Quest gồm:

- Objective.
- Target.
- Progress.
- Reward.
- Status.

Trạng thái:

```text
ACTIVE
  ↓
COMPLETED
  ↓
CLAIMED
```

Reward chỉ được claim một lần.

Progress được backend cập nhật khi hành động tương ứng hoàn tất.

---

# 11. UI / UX Gameplay

## 11.1. Main city screen

Màn hình thành phố gồm:

- Isometric map.
- Resource HUD.
- Player profile.
- Building menu.
- Selected building panel.
- Construction queue.
- Army panel.
- Quest panel.
- World map entry.

## 11.2. Resource HUD

Hiển thị:

```text
Wood      1,000 / 8,000
Stone     1,000 / 8,000
Food      1,000 / 8,000
Gold      1,000 / 8,000
```

Có thể hiển thị production rate:

```text
Wood +60/hour
Stone +45/hour
Food +75/hour
Gold +20/hour
```

## 11.3. Building interaction

Khi chọn công trình:

- Hiển thị tên.
- Level hiện tại.
- Production rate nếu có.
- Upgrade cost.
- Upgrade duration.
- Nút Upgrade.
- Trạng thái xây dựng.

Khi chọn tile trống:

- Hiển thị danh sách công trình có thể xây.
- Công trình chưa đủ điều kiện phải hiển thị lý do khóa.
- Không cho phép gửi request nếu thiếu điều kiện.

## 11.4. Battle screen

Hiển thị:

- Attacker army.
- NPC army.
- Battle animation.
- Round progress.
- Survivors.
- Casualties.
- Result.
- Reward.

Animation không ảnh hưởng đến kết quả thật của trận chiến.

---

# 12. Game Configuration

Mọi thông số gameplay cần được lưu trong cấu hình hoặc seed data có version.

Nhóm cấu hình:

```text
civilizations
resources
buildings
building_costs
building_durations
unit_types
training_costs
training_durations
combat_rules
npc_enemies
quest_definitions
game_limits
```

Không hardcode các con số gameplay vào nhiều service.

## 12.1. Configuration priority

Thứ tự nguồn dữ liệu:

1. Database game configuration.
2. Versioned seed configuration.
3. Default value trong code chỉ dành cho kỹ thuật, không dùng để âm thầm thay thế gameplay config bị thiếu.

Nếu thiếu cấu hình bắt buộc, backend phải trả lỗi cấu hình thay vì tự đặt giá trị mặc định.

## 12.2. Config versioning

Mỗi config cần có version.

Battle phải lưu version combat config được sử dụng để có thể kiểm tra lại kết quả cũ.

Construction và training record lưu thời gian kết thúc đã tính tại thời điểm bắt đầu. Không tính lại thời gian đang chạy nếu admin thay đổi config sau đó.

---

# 13. MVP Balance Summary

| System | Baseline |
|---|---|
| City map | 10x10 |
| Initial resources | 1,000 each |
| Civilization count | 4 |
| Building max level | 5 |
| Unit types | 3 |
| Max army | 5,000 |
| Training queue | 1 per city |
| Construction queue | 1 per city |
| Max units per training order | 100 |
| Offline production cap | 24 hours |
| Base storage | 3,000/resource |
| Warehouse bonus | 5,000/level/resource |
| Battle max rounds | 10 |
| Battle random factor | 0.90–1.10 |
| NPC levels | 1–5 |
| Town Hall levels | 1–5 |

---

# 14. Acceptance Criteria

## Economy

- [ ] Sản lượng tài nguyên được tính dựa trên server time.
- [ ] Sản lượng nhiều công trình được cộng chính xác.
- [ ] Offline production không vượt quá 24 giờ.
- [ ] Không vượt storage capacity.
- [ ] Phần sản lượng thập phân không bị mất sau nhiều lần cập nhật.
- [ ] Civilization bonus được áp dụng đúng.

## Building

- [ ] Có thể xây công trình tại vị trí hợp lệ.
- [ ] Không thể xây chồng lấn.
- [ ] Không thể xây ngoài map.
- [ ] Chi phí được tính theo level mục tiêu.
- [ ] Thời gian xây dựng được tính theo công thức.
- [ ] Chỉ một construction được chạy tại một thời điểm.
- [ ] Không thể nâng cấp công trình khi chưa hoàn thành.

## Army

- [ ] Có thể huấn luyện ba loại quân.
- [ ] Chi phí được tính đúng theo số lượng.
- [ ] Thời gian huấn luyện được tính đúng.
- [ ] Không vượt giới hạn 100 quân/order.
- [ ] Không vượt tổng quân 5,000.
- [ ] Quân chỉ được cộng sau khi training hoàn thành.

## Battle

- [ ] Battle được tính tại backend.
- [ ] Counter multiplier hoạt động đúng.
- [ ] Damage được tính đúng theo attack, defense và HP.
- [ ] Random seed cho phép tái lập kết quả.
- [ ] Quân bị tiêu diệt được trừ khỏi army.
- [ ] Battle report được lưu.
- [ ] Reward chỉ được cấp khi WIN.
- [ ] Không thể nhận reward hai lần.

## Quest

- [ ] Progress được cập nhật từ hành động server đã xác nhận.
- [ ] Reward chỉ được claim một lần.
- [ ] Không thể tự gửi progress từ client để nhận thưởng.

---

# 15. Open Design Decisions

Các quy tắc dưới đây đã được chốt cho MVP baseline. Tuy nhiên, những thay đổi sau MVP cần được ghi nhận thành phiên bản GDD mới:

1. Thêm nghiên cứu công nghệ và nâng cấp quân đội.
2. Mở rộng thành phố lớn hơn 10x10.
3. Nhiều thành phố trên một player.
4. Nhiều hàng đợi xây dựng hoặc huấn luyện.
5. Tài nguyên tiêu hao để duy trì quân đội.
6. NPC có cooldown và trạng thái thế giới.
7. PvP và liên minh.
8. Item, equipment và hero system.
9. Thêm loại quân và công thức khắc chế phức tạp hơn.
10. Tăng giới hạn level và mở rộng progression.

Không triển khai những hệ thống này trong MVP nếu chưa có requirement mới.

---

# 16. Instructions for AI Coding Agent

Khi triển khai Project Civilization, AI Coding Agent phải tuân thủ:

1. Đọc `ARCHITECTURE.md`, `DATABASE.md`, `PROGRESSION_RULES.md` và tài liệu này trước khi code.
2. GDD là nguồn chuẩn cho các con số và luật gameplay MVP.
3. Không tự thay đổi cost, production, duration, combat formula hoặc giới hạn.
4. Không hardcode gameplay values vào controller hoặc frontend.
5. Tạo game configuration/seed data từ các bảng trong GDD.
6. Server là nguồn duy nhất quyết định resource balance, construction completion, training completion và battle result.
7. Viết unit test cho các công thức sản xuất, chi phí, thời gian và chiến đấu.
8. Khi một thông số chưa được mô tả, không tự bịa ra. Báo lại và đề xuất lựa chọn.
9. Nếu implementation không khớp GDD, phải báo rõ requirement nào bị ảnh hưởng.
10. Không mở rộng scope ngoài MVP.

**Definition of Done:**

Một tính năng chỉ được xem là hoàn thành khi:

- Code đã được triển khai.
- Có validation phía server.
- Có unit test hoặc integration test phù hợp.
- Database migration/seed được cập nhật nếu cần.
- API contract được cập nhật.
- Frontend hiển thị đúng trạng thái server trả về.
- Build và test thành công.