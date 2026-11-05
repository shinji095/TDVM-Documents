# PROJECT CIVILIZATION
# ARCHITECTURE DOCUMENT

- **Version:** 1.0
- **Status:** Draft – MVP
- **Architecture style:** Modular Monolith
- **Frontend:** Phaser 3 + TypeScript + Vite
- **Backend:** NestJS + TypeScript
- **Database:** PostgreSQL + Prisma ORM
- **Deployment:** Docker
- **Reference:** `docs/BRD.md`

---

## 1. Mục tiêu kiến trúc

Tài liệu này định nghĩa kiến trúc kỹ thuật cho Project Civilization nhằm:

1. Xây dựng một game chiến thuật xây dựng thành phố trên nền tảng Web.
2. Đảm bảo gameplay có tính nhất quán, đặc biệt với tài nguyên, xây dựng, huấn luyện quân đội và chiến đấu.
3. Cho phép phát triển từng module độc lập trong cùng một backend.
4. Giữ chi phí vận hành và độ phức tạp thấp vì dự án do một developer phát triển với sự hỗ trợ của AI.
5. Có khả năng mở rộng trong tương lai mà không cần thiết kế hệ thống microservices ngay từ MVP.

### Nguyên tắc quan trọng

- Server là nguồn dữ liệu có thẩm quyền (Server Authoritative).
- Client chỉ chịu trách nhiệm hiển thị và gửi yêu cầu hành động.
- Không tin tưởng dữ liệu gameplay do client gửi lên.
- Mọi thay đổi tài nguyên phải được xử lý tại backend.
- Gameplay configuration phải tách khỏi source code.
- Mỗi tính năng phải truy vết được về requirement trong BRD.
- Ưu tiên giải pháp đơn giản, dễ kiểm thử và dễ bảo trì.

---

## 2. Technology Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Game Client | Phaser 3 | Render game 2D Isometric |
| Frontend | TypeScript + Vite | Application bootstrap, UI |
| UI | HTML/CSS + TypeScript | Login, HUD, menus, dialogs |
| Backend | NestJS | REST API, business logic |
| ORM | Prisma | Database access |
| Database | PostgreSQL | Persistent game data |
| Validation | class-validator / class-transformer | Request validation |
| Authentication | JWT | User authentication |
| Password | Argon2id hoặc bcrypt | Password hashing |
| Deployment | Docker | Application packaging |
| Reverse Proxy | Nginx hoặc Caddy | HTTPS, routing |
| Testing | Jest | Unit và integration tests |

### MVP không sử dụng

- Microservices
- Kafka
- Kubernetes
- Redis
- Realtime WebSocket
- Event sourcing
- Distributed transaction

Chỉ bổ sung các công nghệ này khi có nhu cầu thực tế được chứng minh.

---

## 3. High-level Architecture

```mermaid
flowchart TB
    USER["Player Browser"]

    subgraph CLIENT["Frontend - Phaser + TypeScript"]
        APP["Application Layer"]
        UI["HTML/CSS UI"]
        GAME["Phaser Game Engine"]
        STATE["Client State Store"]
        API_CLIENT["API Client"]
    end

    subgraph SERVER["Backend - NestJS Modular Monolith"]
        AUTH["Auth Module"]
        PLAYER["Player Module"]
        CIV["Civilization Module"]
        CITY["City Module"]
        RESOURCE["Resource Module"]
        BUILDING["Building Module"]
        ARMY["Army Module"]
        BATTLE["Battle Module"]
        WORLD["World Module"]
        QUEST["Quest Module"]
        ADMIN["Admin Module"]
        CONFIG["Game Config Module"]
    end

    subgraph DATA["Persistence Layer"]
        PRISMA["Prisma ORM"]
        DB[("PostgreSQL")]
    end

    USER --> CLIENT
    APP --> UI
    APP --> GAME
    UI --> STATE
    GAME --> STATE
    STATE --> API_CLIENT
    API_CLIENT --> AUTH

    AUTH --> PLAYER
    PLAYER --> CIV
    PLAYER --> CITY
    CITY --> RESOURCE
    CITY --> BUILDING
    CITY --> ARMY
    ARMY --> BATTLE
    PLAYER --> WORLD
    PLAYER --> QUEST

    AUTH --> PRISMA
    PLAYER --> PRISMA
    CIV --> PRISMA
    CITY --> PRISMA
    RESOURCE --> PRISMA
    BUILDING --> PRISMA
    ARMY --> PRISMA
    BATTLE --> PRISMA
    WORLD --> PRISMA
    QUEST --> PRISMA
    ADMIN --> CONFIG
    CONFIG --> PRISMA

    PRISMA --> DB
```

### Architecture layers

**Frontend**

- Presentation: HTML/CSS UI và Phaser rendering.
- Application: quản lý màn hình, trạng thái và điều hướng.
- Game: scene, camera, input, tilemap và animation.
- API Client: gọi REST API và xử lý response.
- Client State: lưu dữ liệu hiển thị và trạng thái UI tạm thời.

**Backend**

- Controller: nhận HTTP request, kiểm tra input cơ bản.
- Service: xử lý business logic.
- Repository/Data Access: truy cập dữ liệu qua Prisma.
- Domain: các quy tắc gameplay.
- Config: cung cấp cấu hình game từ database hoặc file cấu hình đã được kiểm soát.

**Database**

- Lưu trạng thái lâu dài của người chơi.
- Lưu tài nguyên, công trình, quân đội và lịch sử chiến đấu.
- Không lưu trạng thái UI hoặc trạng thái render của Phaser.

---

## 4. Backend Architecture

### 4.1. Modular Monolith

Backend triển khai dưới dạng một NestJS application duy nhất nhưng được chia thành các module theo domain.

Cấu trúc đề xuất:

```text
apps/
  game-api/
    src/
      main.ts
      app.module.ts

      common/
        decorators/
        filters/
        guards/
        interceptors/
        pipes/
        exceptions/

      config/
        configuration.ts
        validation.ts

      database/
        prisma.module.ts
        prisma.service.ts

      modules/
        auth/
          auth.module.ts
          auth.controller.ts
          auth.service.ts
          dto/

        player/
          player.module.ts
          player.controller.ts
          player.service.ts
          dto/

        civilization/
          civilization.module.ts
          civilization.controller.ts
          civilization.service.ts

        city/
          city.module.ts
          city.controller.ts
          city.service.ts
          city-map.service.ts

        resource/
          resource.module.ts
          resource.controller.ts
          resource.service.ts
          production.service.ts

        building/
          building.module.ts
          building.controller.ts
          building.service.ts
          construction.service.ts

        army/
          army.module.ts
          army.controller.ts
          army.service.ts
          training.service.ts

        battle/
          battle.module.ts
          battle.controller.ts
          battle.service.ts
          combat-engine.service.ts

        world/
          world.module.ts
          world.controller.ts
          world.service.ts

        quest/
          quest.module.ts
          quest.controller.ts
          quest.service.ts

        admin/
          admin.module.ts
          admin.controller.ts
          admin.service.ts

        game-config/
          game-config.module.ts
          game-config.service.ts

      jobs/
        jobs.module.ts
        production.job.ts
        construction.job.ts
        training.job.ts

      health/
        health.controller.ts
```

### 4.2. Module responsibilities

| Module | Responsibility |
|---|---|
| Auth | Đăng ký, đăng nhập, JWT, xác thực |
| Player | Hồ sơ người chơi, trạng thái tài khoản |
| Civilization | Danh sách nền văn minh và bonus |
| City | Thành phố, bản đồ, vị trí công trình |
| Resource | Số dư, sản xuất, thu thập, giới hạn kho |
| Building | Xây dựng, nâng cấp, hàng đợi |
| Army | Huấn luyện và quản lý quân đội |
| Battle | Tính toán trận đấu, kết quả, phần thưởng |
| World | Bản đồ thế giới và NPC |
| Quest | Nhiệm vụ, tiến độ, nhận thưởng |
| Admin | Quản trị cấu hình và dữ liệu game |
| Game Config | Cấu hình gameplay dùng chung |

### 4.3. Quy tắc phụ thuộc giữa module

- Module không được truy cập trực tiếp Prisma model của module khác để thay đổi dữ liệu.
- Module cần dữ liệu hoặc hành động của module khác phải thông qua service hoặc interface công khai.
- Không tạo vòng phụ thuộc giữa các module.
- Business logic không được đặt trong controller.
- Không viết SQL hoặc Prisma query trực tiếp trong controller.
- Những thao tác thay đổi nhiều domain phải có một application service điều phối transaction.

Ví dụ:

`BuildingService.startConstruction()` có thể sử dụng `ResourceService` để kiểm tra và trừ tài nguyên, nhưng việc trừ tài nguyên và tạo công trình phải được thực hiện trong cùng transaction.

---

## 5. Frontend Architecture

### 5.1. Folder structure

```text
apps/
  web-game/
    src/
      main.ts

      app/
        game-app.ts
        scene-manager.ts

      game/
        config/
          game-config.ts

        scenes/
          BootScene.ts
          PreloadScene.ts
          LoginScene.ts
          CityScene.ts
          WorldScene.ts

        map/
          IsoMap.ts
          IsoTile.ts
          GridPosition.ts
          CoordinateConverter.ts

        entities/
          BuildingEntity.ts
          NPCEntity.ts
          UnitEntity.ts

        systems/
          SelectionSystem.ts
          PlacementSystem.ts
          CameraSystem.ts

      ui/
        components/
        screens/
        dialogs/
        hud/

      services/
        api/
          api-client.ts
          auth-api.ts
          city-api.ts
          resource-api.ts
          building-api.ts
          army-api.ts
          battle-api.ts

      stores/
        auth.store.ts
        player.store.ts
        city.store.ts
        resource.store.ts

      types/
        api.types.ts
        game.types.ts

      assets/
        images/
        sprites/
        tiles/
        audio/
```

### 5.2. Frontend responsibilities

Phaser chịu trách nhiệm:

- Render bản đồ Isometric.
- Camera và zoom.
- Input chuột.
- Hiển thị công trình và NPC.
- Animation.
- Hiển thị trạng thái lựa chọn tile hoặc công trình.

HTML/CSS chịu trách nhiệm:

- Login.
- HUD tài nguyên.
- Menu xây dựng.
- Dialog nâng cấp.
- Dialog huấn luyện quân.
- Battle report.
- Quest panel.
- Các giao diện quản lý.

Không nên cố gắng xây dựng toàn bộ UI bằng Phaser. Những giao diện dạng form, danh sách và dialog nên sử dụng HTML/CSS.

### 5.3. Isometric coordinate system

MVP sử dụng bản đồ 10x10 tile.

Quy ước:

- `x`: tọa độ cột.
- `y`: tọa độ hàng.
- `tileWidth`: chiều rộng tile.
- `tileHeight`: chiều cao tile.

Công thức chuyển từ grid sang screen:

```typescript
function gridToScreen(
  x: number,
  y: number,
  tileWidth: number,
  tileHeight: number,
) {
  return {
    screenX: (x - y) * (tileWidth / 2),
    screenY: (x + y) * (tileHeight / 2),
  };
}
```

Công thức nghịch đảo:

```typescript
function screenToGrid(
  screenX: number,
  screenY: number,
  tileWidth: number,
  tileHeight: number,
) {
  const x =
    screenX / tileWidth +
    screenY / tileHeight;

  const y =
    screenY / tileHeight -
    screenX / tileWidth;

  return {
    x: Math.round(x),
    y: Math.round(y),
  };
}
```

Lưu ý: trước khi chuyển tọa độ, cần loại bỏ camera offset, zoom và viewport transform.

---

## 6. Game Logic Architecture

### 6.1. Server-authoritative principle

Client không được tự quyết định:

- Số lượng tài nguyên hiện có.
- Chi phí xây dựng.
- Thời gian xây dựng.
- Công trình đã hoàn thành hay chưa.
- Số quân thực tế.
- Kết quả trận chiến.
- Phần thưởng nhận được.
- Trạng thái nhiệm vụ.

Client chỉ gửi ý định:

```json
{
  "buildingTypeId": "barracks",
  "position": {
    "x": 4,
    "y": 3
  }
}
```

Server kiểm tra dữ liệu, áp dụng luật chơi và trả về trạng thái mới.

### 6.2. Resource production

Không yêu cầu backend phải chạy một timer riêng cho từng người chơi.

Tài nguyên được tính dựa trên:

- Số lượng công trình sản xuất.
- Level công trình.
- Production rate.
- Thời điểm cập nhật gần nhất.
- Storage capacity.

Công thức tổng quát:

```text
ElapsedSeconds = CurrentServerTime - LastUpdatedAt

ProducedAmount = ProductionRatePerSecond * ElapsedSeconds

AvailableAmount = min(
    CurrentAmount + ProducedAmount,
    StorageCapacity
)
```

Khi người chơi thực hiện một hành động liên quan đến tài nguyên:

1. Server đọc trạng thái tài nguyên.
2. Tính sản lượng phát sinh từ lần cập nhật gần nhất.
3. Áp dụng giới hạn kho.
4. Cập nhật số dư và timestamp.
5. Thực hiện hành động mới trong transaction.
6. Trả về số dư mới.

Phải xử lý trường hợp nhiều request đồng thời để tránh cộng tài nguyên hoặc trừ tài nguyên sai.

### 6.3. Construction lifecycle

```mermaid
stateDiagram-v2
    [*] --> NotBuilt
    NotBuilt --> InProgress: Start construction
    InProgress --> Completed: Finish construction
    Completed --> UpgradeInProgress: Start upgrade
    UpgradeInProgress --> Completed: Finish upgrade
    InProgress --> Cancelled: Cancel if allowed
    UpgradeInProgress --> Cancelled: Cancel if allowed
```

Quy tắc:

- Chỉ server được xác nhận công trình hoàn thành.
- Thời gian hoàn thành được xác định bằng `startedAt` và `endsAt`.
- Client có thể hiển thị countdown nhưng không được tự hoàn thành công trình.
- Việc hoàn thành có thể được cập nhật lazy khi người chơi truy cập hoặc qua background job.
- Quy tắc hoàn tiền khi hủy cần được chốt trong GDD.

### 6.4. Army training lifecycle

```mermaid
stateDiagram-v2
    [*] --> Queued
    Queued --> Training: Start training
    Training --> Completed: Finish training
    Training --> Cancelled: Cancel if allowed
    Completed --> [*]
    Cancelled --> [*]
```

Việc huấn luyện quân đội cũng cần dùng server timestamp.

### 6.5. Battle engine

Battle engine được triển khai ở backend dưới dạng service độc lập:

```text
BattleService
    |
    +-- ValidateBattleRequest
    |
    +-- LoadAttackerArmy
    |
    +-- LoadNPCDefense
    |
    +-- LoadCombatConfig
    |
    +-- CombatEngine
    |      |
    |      +-- CalculateUnitStats
    |      +-- CalculateDamage
    |      +-- ResolveRounds
    |      +-- CalculateSurvivors
    |
    +-- CalculateRewards
    |
    +-- PersistBattleResult
    |
    +-- ApplyRewards
```

Nguyên tắc:

- Client không gửi kết quả trận đấu.
- Client không được gửi số quân sống sót hoặc phần thưởng.
- Server tải đội quân thực tế từ database.
- Server xác định kết quả và lưu battle report.
- Battle và reward phải được ghi nhận nhất quán trong transaction.
- Công thức chiến đấu, counter unit và random seed phải được cấu hình rõ ràng trong GDD/GAME_CONFIG trước khi triển khai chính thức.

---

## 7. API Architecture

### 7.1. API conventions

- Base path: `/api/v1`
- Format: JSON
- Authentication: Bearer JWT
- Time: ISO 8601 UTC
- ID: UUID
- Naming: camelCase
- HTTP status code theo chuẩn REST.

Response thành công:

```json
{
  "data": {},
  "meta": {
    "requestId": "uuid"
  }
}
```

Response lỗi:

```json
{
  "error": {
    "code": "INSUFFICIENT_RESOURCES",
    "message": "Not enough resources",
    "details": {}
  },
  "meta": {
    "requestId": "uuid"
  }
}
```

### 7.2. API endpoint dự kiến

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Đăng ký |
| POST | `/auth/login` | Đăng nhập |
| GET | `/players/me` | Hồ sơ người chơi |
| POST | `/players/civilization` | Chọn civilization |
| GET | `/city` | Lấy dữ liệu thành phố |
| GET | `/city/map` | Lấy bản đồ thành phố |
| GET | `/resources` | Lấy số dư tài nguyên |
| POST | `/resources/collect` | Thu thập tài nguyên |
| GET | `/buildings` | Danh sách công trình |
| POST | `/buildings` | Xây công trình |
| POST | `/buildings/:id/upgrade` | Nâng cấp |
| POST | `/buildings/:id/cancel` | Hủy xây dựng nếu được phép |
| GET | `/army` | Lấy quân đội |
| POST | `/army/train` | Huấn luyện |
| GET | `/battles` | Lịch sử trận đấu |
| POST | `/battles/npc` | Tấn công NPC |
| GET | `/world/map` | Bản đồ thế giới |
| GET | `/quests` | Danh sách nhiệm vụ |
| POST | `/quests/:id/claim` | Nhận thưởng |

Danh sách endpoint là thiết kế ban đầu; request/response schema chi tiết sẽ được định nghĩa trong `API_SPEC.md`.

### 7.3. Idempotency

Các API có thể gây thay đổi tài nguyên cần hỗ trợ idempotency.

Ví dụ:

```http
POST /api/v1/buildings
Authorization: Bearer <token>
Idempotency-Key: 7e7d...
```

Nếu client gửi lại cùng một request do timeout hoặc mất kết nối, server không được trừ tài nguyên hoặc tạo công trình lần thứ hai.

MVP nên có bảng lưu idempotency key hoặc cơ chế tương đương với unique constraint và response đã xử lý.

---

## 8. Transaction & Concurrency

### 8.1. Resource transaction

Ví dụ khi xây dựng:

```text
BEGIN TRANSACTION

1. Lock relevant player/city/resource rows.
2. Update production to current server time.
3. Validate building placement.
4. Validate building prerequisite.
5. Validate available resources.
6. Deduct resources.
7. Create construction record.
8. Create building record.
9. Update construction queue.

COMMIT
```

Nếu bất kỳ bước nào thất bại, rollback toàn bộ transaction.

### 8.2. Concurrency control

Sử dụng:

- PostgreSQL transaction.
- Row-level lock khi cần.
- Unique constraint.
- Optimistic version field nếu phù hợp.
- Idempotency key cho request có tác động kinh tế.

Không dựa vào frontend để ngăn người chơi click nhiều lần.

### 8.3. Time handling

- Backend dùng UTC.
- Database dùng `TIMESTAMPTZ`.
- Client chuyển sang timezone của người chơi khi hiển thị.
- Không sử dụng đồng hồ client để quyết định hoàn thành xây dựng hoặc huấn luyện.

---

## 9. Security Architecture

### 9.1. Authentication

- Password phải được hash bằng Argon2id hoặc bcrypt.
- Access token có thời hạn.
- Không lưu password dạng plain text.
- Kiểm tra JWT ở các endpoint cần đăng nhập.

### 9.2. Authorization

- Player chỉ được truy cập dữ liệu thuộc sở hữu của mình.
- Mọi query lấy city, resource, building, army phải ràng buộc với `playerId` từ token.
- Không tin `playerId` gửi từ client.
- Admin endpoint phải có role riêng.

### 9.3. Gameplay protection

- Validate mọi input.
- Giới hạn request rate cho endpoint nhạy cảm.
- Chống replay bằng idempotency.
- Kiểm tra tài nguyên và prerequisite ở server.
- Ghi log các hành động ảnh hưởng kinh tế.
- Không trả thông tin bí mật của NPC hoặc cấu hình admin nếu không cần thiết.

### 9.4. Audit

Các hành động cần audit:

- Đăng nhập thất bại bất thường.
- Thay đổi tài nguyên.
- Xây dựng và nâng cấp.
- Huấn luyện quân.
- Chiến đấu và nhận thưởng.
- Admin thay đổi game configuration.

---

## 10. Background Jobs

MVP không bắt buộc phải có Redis hoặc BullMQ.

Có thể sử dụng:

- Lazy calculation khi người chơi truy cập.
- Scheduled task đơn giản để xử lý các bản ghi hết hạn.
- Database làm nguồn dữ liệu chính.

Các tác vụ có thể cần xử lý:

| Job | Purpose |
|---|---|
| Construction completion | Đánh dấu công trình hoàn thành |
| Training completion | Hoàn tất huấn luyện |
| Resource reconciliation | Kiểm tra tính nhất quán tài nguyên |
| Quest update | Cập nhật tiến độ nhiệm vụ nếu cần |

Background job phải có khả năng chạy lặp lại an toàn (idempotent).

---

## 11. Deployment Architecture

### MVP deployment

```mermaid
flowchart TB
    PLAYER["Browser"]
    PROXY["Nginx / Caddy"]
    WEB["Static Web App"]
    API["NestJS Container"]
    DB[("PostgreSQL")]

    PLAYER --> PROXY
    PROXY --> WEB
    PROXY --> API
    API --> DB
```

Docker Compose dự kiến:

```text
project-civilization/
  docker-compose.yml
  apps/
    web-game/
    game-api/
  packages/
    shared/
  prisma/
  docs/
```

Các môi trường:

- Local development.
- Staging.
- Production.

Database production phải có backup định kỳ và quy trình restore được kiểm tra.

---

## 12. Observability & Error Handling

MVP cần có:

- Structured logging.
- Request ID.
- Error code thống nhất.
- Health check endpoint.
- Database connection health check.
- Log các hành động gameplay quan trọng.

Không ghi log password, JWT hoặc secret.

Các lỗi gameplay nên có mã rõ ràng, ví dụ:

```text
INSUFFICIENT_RESOURCES
BUILDING_LIMIT_REACHED
INVALID_BUILDING_POSITION
PREREQUISITE_NOT_MET
CONSTRUCTION_QUEUE_FULL
INSUFFICIENT_UNITS
BATTLE_NOT_AVAILABLE
QUEST_ALREADY_CLAIMED
```

---

## 13. Testing Strategy

| Test type | Scope |
|---|---|
| Unit test | Resource calculation, combat formula, building rules |
| Integration test | Service + PostgreSQL |
| API test | Authentication, validation, authorization |
| Concurrency test | Trừ tài nguyên đồng thời |
| E2E test | Login → Build → Train → Battle → Reward |
| Regression test | Các luồng gameplay đã hoàn thành |

Các quy tắc kinh tế và chiến đấu cần có unit test trước khi mở rộng gameplay.

---

## 14. Architecture Decision Records

| ID | Decision | Reason |
|---|---|---|
| ADR-001 | Modular Monolith | Giảm độ phức tạp vận hành |
| ADR-002 | Phaser 3 | Phù hợp game 2D Isometric trên Web |
| ADR-003 | NestJS | Cấu trúc module rõ ràng |
| ADR-004 | PostgreSQL | Transaction và quan hệ dữ liệu |
| ADR-005 | Prisma | Type-safe database access |
| ADR-006 | Server-authoritative | Bảo vệ tính toàn vẹn gameplay |
| ADR-007 | Lazy resource calculation | Không cần timer cho từng người chơi |
| ADR-008 | REST API | Đơn giản cho MVP |
| ADR-009 | No Redis initially | Tránh thêm hạ tầng chưa cần thiết |

Mọi thay đổi kiến trúc quan trọng cần bổ sung ADR mới, không âm thầm thay đổi quyết định cũ.

---

## 15. Open Technical Decisions

Các mục sau cần được xác nhận trước khi triển khai đầy đủ:

1. Công thức chiến đấu và counter unit.
2. Cơ chế random trong battle.
3. Quy tắc hủy xây dựng và hoàn tài nguyên.
4. Số lượng công trình tối đa.
5. Quy tắc mở rộng bản đồ.
6. Cơ chế hàng đợi huấn luyện.
7. Chính sách offline production và giới hạn thời gian tích lũy.
8. Cơ chế lưu và cập nhật phiên bản game configuration.

Không tự chọn giá trị gameplay cuối cùng nếu chưa có xác nhận trong GDD.