# PROJECT CIVILIZATION
# API SPECIFICATION

- **Version:** 1.0
- **Status:** MVP Baseline
- **Base URL:** `/api/v1`
- **Protocol:** HTTPS
- **Format:** JSON
- **Authentication:** JWT Bearer Token
- **Related documents:** `GDD.md`, `ARCHITECTURE.md`, `DATABASE.md`

---

## 1. Overview

Tài liệu này mô tả chi tiết các REST API endpoints cho Project Civilization MVP.

### 1.1. General Conventions

**Request Headers:**
```http
Content-Type: application/json
Authorization: Bearer <access_token>
Idempotency-Key: <uuid> (optional, for state-changing operations)
```

**Response Format:**

Success (2xx):
```json
{
  "data": {},
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

Error (4xx, 5xx):
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "details": {}
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

### 1.2. Common Error Codes

| Code | HTTP Status | Description |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid token |
| `FORBIDDEN` | 403 | No permission |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 400 | Invalid input |
| `INSUFFICIENT_RESOURCES` | 400 | Not enough resources |
| `PREREQUISITE_NOT_MET` | 400 | Building/tech requirement not met |
| `QUEUE_FULL` | 400 | Construction/training queue full |
| `INVALID_POSITION` | 400 | Invalid building placement |
| `BUILDING_OVERLAP` | 400 | Building overlaps existing structure |
| `INSUFFICIENT_ARMY` | 400 | Not enough units |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Server error |

### 1.3. Timestamp Format

All timestamps use ISO 8601 UTC format:
```
2026-10-31T16:00:00.000Z
```

### 1.4. ID Format

All IDs are UUIDv4:
```
550e8400-e29b-41d4-a716-446655440000
```

---

## 2. Authentication

### 2.1. Register

**Endpoint:** `POST /auth/register`

**Authentication Required:** No

**Request:**
```json
{
  "email": "player@example.com",
  "password": "SecurePass123!",
  "username": "PlayerOne"
}
```

**Request Validation:**
- `email`: valid email format, max 255 chars, unique
- `password`: min 8 chars, max 100 chars, must contain uppercase, lowercase, number
- `username`: 3-30 chars, alphanumeric + underscore, unique

**Response (201 Created):**
```json
{
  "data": {
    "user": {
      "id": "uuid",
      "email": "player@example.com",
      "status": "ACTIVE",
      "createdAt": "2026-10-31T16:00:00.000Z"
    },
    "player": {
      "id": "uuid",
      "username": "PlayerOne",
      "level": 1,
      "exp": 0,
      "civilizationId": null,
      "createdAt": "2026-10-31T16:00:00.000Z"
    },
    "tokens": {
      "accessToken": "eyJhbGc...",
      "refreshToken": "eyJhbGc...",
      "expiresIn": 3600
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `EMAIL_ALREADY_EXISTS` (400): Email đã được sử dụng
- `USERNAME_ALREADY_EXISTS` (400): Username đã được sử dụng
- `VALIDATION_ERROR` (400): Input không hợp lệ

---

### 2.2. Login

**Endpoint:** `POST /auth/login`

**Authentication Required:** No

**Request:**
```json
{
  "email": "player@example.com",
  "password": "SecurePass123!"
}
```

**Response (200 OK):**
```json
{
  "data": {
    "user": {
      "id": "uuid",
      "email": "player@example.com",
      "status": "ACTIVE"
    },
    "player": {
      "id": "uuid",
      "username": "PlayerOne",
      "level": 5,
      "exp": 1250,
      "civilizationId": "uuid"
    },
    "tokens": {
      "accessToken": "eyJhbGc...",
      "refreshToken": "eyJhbGc...",
      "expiresIn": 3600
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `INVALID_CREDENTIALS` (401): Email hoặc password sai
- `ACCOUNT_BLOCKED` (403): Tài khoản bị khóa

---

### 2.3. Refresh Token

**Endpoint:** `POST /auth/refresh`

**Authentication Required:** No (but requires valid refresh token)

**Request:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

**Response (200 OK):**
```json
{
  "data": {
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc...",
    "expiresIn": 3600
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `INVALID_TOKEN` (401): Refresh token không hợp lệ hoặc đã hết hạn
- `TOKEN_REVOKED` (401): Token đã bị thu hồi

---

### 2.4. Logout

**Endpoint:** `POST /auth/logout`

**Authentication Required:** No. The refresh token in the body is the credential; logging out must work after the access token expires.

**Request:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

**Response (200 OK):**
```json
{
  "data": {
    "message": "Logged out successfully"
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 3. Player

### 3.1. Get Player Profile

**Endpoint:** `GET /players/me`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "id": "uuid",
    "userId": "uuid",
    "username": "PlayerOne",
    "level": 5,
    "exp": 1250,
    "expRequired": 1119,
    "civilization": {
      "id": "uuid",
      "code": "ROME",
      "name": "Roman",
      "bonuses": {
        "constructionTimeMultiplier": 1.0,
        "productionMultipliers": {},
        "unitAttackMultipliers": {
          "INFANTRY": 1.05
        }
      }
    },
    "city": {
      "id": "uuid",
      "name": "Rome",
      "mapWidth": 10,
      "mapHeight": 10
    },
    "createdAt": "2026-10-20T10:00:00.000Z",
    "updatedAt": "2026-10-31T16:00:00.000Z"
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 4. Civilization

### 4.1. List Civilizations

**Endpoint:** `GET /civilizations`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "civilizations": [
      {
        "id": "uuid",
        "code": "ZHONGGUO",
        "name": "Trung Thổ",
        "description": "Construction time -5%",
        "bonuses": {
          "constructionTimeMultiplier": 0.95,
          "productionMultipliers": {},
          "unitAttackMultipliers": {}
        },
        "isActive": true
      },
      {
        "id": "uuid",
        "code": "PERSIA",
        "name": "Ba Tư",
        "description": "Gold production +10%",
        "bonuses": {
          "constructionTimeMultiplier": 1.0,
          "productionMultipliers": {
            "GOLD": 1.1
          },
          "unitAttackMultipliers": {}
        },
        "isActive": true
      },
      {
        "id": "uuid",
        "code": "ROME",
        "name": "Roman",
        "description": "Infantry attack +5%",
        "bonuses": {
          "constructionTimeMultiplier": 1.0,
          "productionMultipliers": {},
          "unitAttackMultipliers": {
            "INFANTRY": 1.05
          }
        },
        "isActive": true
      },
      {
        "id": "uuid",
        "code": "EGYPT",
        "name": "Ai Cập",
        "description": "Food production +10%",
        "bonuses": {
          "constructionTimeMultiplier": 1.0,
          "productionMultipliers": {
            "FOOD": 1.1
          },
          "unitAttackMultipliers": {}
        },
        "isActive": true
      }
    ]
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 4.2. Select Civilization

**Endpoint:** `POST /players/civilization`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{
  "civilizationId": "uuid"
}
```

**Response (200 OK):**
```json
{
  "data": {
    "player": {
      "id": "uuid",
      "civilizationId": "uuid",
      "civilization": {
        "code": "ROME",
        "name": "Roman"
      }
    },
    "city": {
      "id": "uuid",
      "name": "Rome",
      "buildings": [
        {
          "id": "uuid",
          "buildingCode": "TOWN_HALL",
          "level": 1,
          "gridX": 4,
          "gridY": 4
        }
      ],
      "resources": {
        "WOOD": 1000,
        "STONE": 1000,
        "FOOD": 1000,
        "GOLD": 1000
      }
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `CIVILIZATION_ALREADY_SELECTED` (400): Đã chọn civilization rồi
- `CIVILIZATION_NOT_FOUND` (404): Civilization không tồn tại
- `CIVILIZATION_NOT_ACTIVE` (400): Civilization không khả dụng

---

## 5. City

### 5.1. Get City Overview

**Endpoint:** `GET /city`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "city": {
      "id": "uuid",
      "playerId": "uuid",
      "name": "Rome",
      "mapWidth": 10,
      "mapHeight": 10,
      "lastResourceUpdateAt": "2026-10-31T15:50:00.000Z",
      "createdAt": "2026-10-20T10:00:00.000Z",
      "updatedAt": "2026-10-31T16:00:00.000Z"
    },
    "buildingCount": 8,
    "armySize": 250
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 5.2. Get City Map

**Endpoint:** `GET /city/map`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "map": {
      "width": 10,
      "height": 10,
      "tiles": [
        {
          "gridX": 0,
          "gridY": 0,
          "terrainType": "NORMAL",
          "isBuildable": true,
          "building": null
        },
        {
          "gridX": 4,
          "gridY": 4,
          "terrainType": "NORMAL",
          "isBuildable": false,
          "building": {
            "id": "uuid",
            "buildingCode": "TOWN_HALL",
            "level": 3,
            "footprint": {
              "width": 2,
              "height": 2
            }
          }
        }
      ]
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 6. Resources

### 6.1. Get Resources

**Endpoint:** `GET /resources`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "resources": [
      {
        "resourceCode": "WOOD",
        "amount": 5420,
        "productionPerHour": 225,
        "storageCapacity": 18000,
        "productionRemainder": 0.347,
        "updatedAt": "2026-10-31T16:00:00.000Z"
      },
      {
        "resourceCode": "STONE",
        "amount": 3100,
        "productionPerHour": 168.75,
        "storageCapacity": 18000,
        "productionRemainder": 0.125,
        "updatedAt": "2026-10-31T16:00:00.000Z"
      },
      {
        "resourceCode": "FOOD",
        "amount": 4800,
        "productionPerHour": 281.25,
        "storageCapacity": 18000,
        "productionRemainder": 0.891,
        "updatedAt": "2026-10-31T16:00:00.000Z"
      },
      {
        "resourceCode": "GOLD",
        "amount": 1250,
        "productionPerHour": 50,
        "storageCapacity": 18000,
        "productionRemainder": 0.0,
        "updatedAt": "2026-10-31T16:00:00.000Z"
      }
    ],
    "lastUpdateAt": "2026-10-31T16:00:00.000Z"
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 7. Buildings

### 7.1. List Buildings

**Endpoint:** `GET /buildings`

**Authentication Required:** Yes

**Query Parameters:**
- `status` (optional): `ACTIVE`, `UPGRADING`

**Response (200 OK):**
```json
{
  "data": {
    "buildings": [
      {
        "id": "uuid",
        "buildingCode": "TOWN_HALL",
        "name": "Town Hall",
        "level": 3,
        "gridX": 4,
        "gridY": 4,
        "footprint": {
          "width": 2,
          "height": 2
        },
        "status": "ACTIVE",
        "createdAt": "2026-10-20T10:00:00.000Z",
        "updatedAt": "2026-10-28T14:00:00.000Z"
      },
      {
        "id": "uuid",
        "buildingCode": "SAWMILL",
        "name": "Sawmill",
        "level": 3,
        "gridX": 2,
        "gridY": 2,
        "footprint": {
          "width": 1,
          "height": 1
        },
        "status": "ACTIVE",
        "productionResource": "WOOD",
        "productionPerHour": 135,
        "createdAt": "2026-10-20T10:00:00.000Z",
        "updatedAt": "2026-10-25T12:00:00.000Z"
      }
    ]
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 7.2. Get Building Details

**Endpoint:** `GET /buildings/:id`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "building": {
      "id": "uuid",
      "buildingCode": "SAWMILL",
      "name": "Sawmill",
      "level": 3,
      "gridX": 2,
      "gridY": 2,
      "footprint": {
        "width": 1,
        "height": 1
      },
      "status": "ACTIVE",
      "productionResource": "WOOD",
      "productionPerHour": 135,
      "createdAt": "2026-10-20T10:00:00.000Z",
      "updatedAt": "2026-10-25T12:00:00.000Z"
    },
    "upgradeInfo": {
      "canUpgrade": true,
      "nextLevel": 4,
      "cost": {
        "WOOD": 620,
        "STONE": 210,
        "GOLD": 80
      },
      "duration": 202,
      "prerequisites": {
        "met": true,
        "requirements": [
          {
            "type": "BUILDING_LEVEL",
            "buildingCode": "TOWN_HALL",
            "requiredLevel": 1,
            "currentLevel": 3,
            "met": true
          }
        ]
      }
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 7.3. Build New Building

**Endpoint:** `POST /buildings`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{
  "buildingCode": "QUARRY",
  "gridX": 6,
  "gridY": 2
}
```

**Response (201 Created):**
```json
{
  "data": {
    "building": {
      "id": "uuid",
      "buildingCode": "QUARRY",
      "name": "Quarry",
      "level": 1,
      "gridX": 6,
      "gridY": 2,
      "status": "UNDER_CONSTRUCTION",
      "createdAt": "2026-10-31T16:00:00.000Z"
    },
    "constructionQueue": {
      "id": "uuid",
      "buildingId": "uuid",
      "buildingCode": "QUARRY",
      "targetLevel": 1,
      "status": "IN_PROGRESS",
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completesAt": "2026-10-31T16:01:30.000Z",
      "remainingSeconds": 90
    },
    "resourcesSpent": {
      "WOOD": 150,
      "STONE": 100,
      "GOLD": 20
    },
    "resourcesRemaining": {
      "WOOD": 5270,
      "STONE": 3000,
      "FOOD": 4800,
      "GOLD": 1230
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `INSUFFICIENT_RESOURCES` (400): Không đủ tài nguyên
- `QUEUE_FULL` (400): Construction queue đang bận
- `INVALID_POSITION` (400): Vị trí không hợp lệ
- `BUILDING_OVERLAP` (400): Chồng lấn với công trình khác
- `OUT_OF_BOUNDS` (400): Ngoài bản đồ
- `PREREQUISITE_NOT_MET` (400): Chưa đủ điều kiện
- `BUILDING_LIMIT_REACHED` (400): Đã đạt giới hạn số lượng
- `BUILDING_NOT_BUILDABLE` (400): Không thể xây mới (như Town Hall)

---

### 7.4. Upgrade Building

**Endpoint:** `POST /buildings/:id/upgrade`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "data": {
    "building": {
      "id": "uuid",
      "buildingCode": "SAWMILL",
      "level": 3,
      "status": "UPGRADING"
    },
    "constructionQueue": {
      "id": "uuid",
      "buildingId": "uuid",
      "buildingCode": "SAWMILL",
      "targetLevel": 4,
      "status": "IN_PROGRESS",
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completesAt": "2026-10-31T16:03:22.000Z",
      "remainingSeconds": 202
    },
    "resourcesSpent": {
      "WOOD": 620,
      "STONE": 210,
      "GOLD": 80
    },
    "resourcesRemaining": {
      "WOOD": 4650,
      "STONE": 2790,
      "FOOD": 4800,
      "GOLD": 1150
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `BUILDING_NOT_FOUND` (404)
- `BUILDING_MAX_LEVEL` (400): Đã đạt level tối đa
- `INSUFFICIENT_RESOURCES` (400)
- `QUEUE_FULL` (400)
- `PREREQUISITE_NOT_MET` (400)

---

### 7.5. Get Construction Queue

**Endpoint:** `GET /buildings/construction-queue`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "queue": {
      "id": "uuid",
      "buildingId": "uuid",
      "buildingCode": "SAWMILL",
      "buildingName": "Sawmill",
      "currentLevel": 3,
      "targetLevel": 4,
      "gridX": 2,
      "gridY": 2,
      "status": "IN_PROGRESS",
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completesAt": "2026-10-31T16:03:22.000Z",
      "remainingSeconds": 202
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Response when empty (200 OK):**
```json
{
  "data": {
    "queue": null
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 8. Army

### 8.1. Get Army

**Endpoint:** `GET /army`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "units": [
      {
        "unitCode": "INFANTRY",
        "name": "Infantry",
        "class": "INFANTRY",
        "quantity": 120,
        "stats": {
          "hp": 100,
          "attack": 21,
          "defense": 15
        },
        "updatedAt": "2026-10-31T15:30:00.000Z"
      },
      {
        "unitCode": "ARCHER",
        "name": "Archer",
        "class": "RANGED",
        "quantity": 80,
        "stats": {
          "hp": 60,
          "attack": 25,
          "defense": 5
        },
        "updatedAt": "2026-10-31T14:00:00.000Z"
      },
      {
        "unitCode": "CAVALRY",
        "name": "Cavalry",
        "class": "CAVALRY",
        "quantity": 50,
        "stats": {
          "hp": 150,
          "attack": 30,
          "defense": 10
        },
        "updatedAt": "2026-10-30T10:00:00.000Z"
      }
    ],
    "totalSize": 250,
    "maxSize": 5000
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 8.2. Train Units

**Endpoint:** `POST /army/train`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{
  "unitCode": "INFANTRY",
  "quantity": 50
}
```

**Request Validation:**
- `unitCode`: INFANTRY, ARCHER, CAVALRY
- `quantity`: 1-100

**Response (201 Created):**
```json
{
  "data": {
    "trainingQueue": {
      "id": "uuid",
      "unitCode": "INFANTRY",
      "unitName": "Infantry",
      "quantity": 50,
      "status": "IN_PROGRESS",
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completesAt": "2026-10-31T16:25:00.000Z",
      "remainingSeconds": 1500
    },
    "resourcesSpent": {
      "FOOD": 1000,
      "GOLD": 250
    },
    "resourcesRemaining": {
      "WOOD": 4650,
      "STONE": 2790,
      "FOOD": 3800,
      "GOLD": 900
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `INSUFFICIENT_RESOURCES` (400)
- `QUEUE_FULL` (400): Training queue đang bận
- `INVALID_QUANTITY` (400): Quantity phải từ 1-100
- `ARMY_SIZE_EXCEEDED` (400): Vượt quá giới hạn 5000 units
- `TRAINING_BUILDING_NOT_FOUND` (400): Chưa có công trình huấn luyện
- `TRAINING_BUILDING_NOT_ACTIVE` (400): Công trình chưa hoàn thành

---

### 8.3. Get Training Queue

**Endpoint:** `GET /army/training-queue`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "queue": {
      "id": "uuid",
      "unitCode": "INFANTRY",
      "unitName": "Infantry",
      "quantity": 50,
      "status": "IN_PROGRESS",
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completesAt": "2026-10-31T16:25:00.000Z",
      "remainingSeconds": 1500
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 9. Battle

### 9.1. List Available NPCs

**Endpoint:** `GET /world/npcs`

**Authentication Required:** Yes

**Query Parameters:**
- `level` (optional): Filter by NPC level (1-5)

**Response (200 OK):**
```json
{
  "data": {
    "npcs": [
      {
        "id": "uuid",
        "code": "BANDIT_CAMP_LV1",
        "name": "Bandit Camp",
        "level": 1,
        "composition": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        },
        "estimatedPower": 3500,
        "rewards": {
          "WOOD": 100,
          "STONE": 50,
          "FOOD": 100,
          "GOLD": 25,
          "EXP": 50
        },
        "isActive": true
      },
      {
        "id": "uuid",
        "code": "RAIDERS_LV2",
        "name": "Raiders",
        "level": 2,
        "composition": {
          "INFANTRY": 35,
          "ARCHER": 20,
          "CAVALRY": 10
        },
        "estimatedPower": 8500,
        "rewards": {
          "WOOD": 200,
          "STONE": 100,
          "FOOD": 200,
          "GOLD": 50,
          "EXP": 120
        },
        "isActive": true
      }
    ]
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 9.2. Attack NPC

**Endpoint:** `POST /battles/npc`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{
  "npcEnemyId": "uuid",
  "army": {
    "INFANTRY": 50,
    "ARCHER": 30,
    "CAVALRY": 20
  }
}
```

**Request Validation:**
- Must have at least 1 unit
- Cannot exceed owned army quantities
- NPC must exist and be active

**Response (201 Created):**
```json
{
  "data": {
    "battle": {
      "id": "uuid",
      "cityId": "uuid",
      "npcEnemyId": "uuid",
      "npcName": "Bandit Camp",
      "npcLevel": 1,
      "status": "COMPLETED",
      "result": "WIN",
      "totalRounds": 3,
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completedAt": "2026-10-31T16:00:01.000Z"
    },
    "armies": {
      "attacker": {
        "initial": {
          "INFANTRY": 50,
          "ARCHER": 30,
          "CAVALRY": 20
        },
        "remaining": {
          "INFANTRY": 42,
          "ARCHER": 25,
          "CAVALRY": 18
        },
        "casualties": {
          "INFANTRY": 8,
          "ARCHER": 5,
          "CAVALRY": 2
        }
      },
      "defender": {
        "initial": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        },
        "remaining": {
          "INFANTRY": 0,
          "ARCHER": 0,
          "CAVALRY": 0
        },
        "casualties": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        }
      }
    },
    "rounds": [
      {
        "roundNumber": 1,
        "attackerState": {
          "INFANTRY": 50,
          "ARCHER": 30,
          "CAVALRY": 20
        },
        "defenderState": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        },
        "damageDealt": {
          "byAttacker": 1250,
          "byDefender": 420
        },
        "casualties": {
          "attacker": {
            "INFANTRY": 3,
            "ARCHER": 1,
            "CAVALRY": 0
          },
          "defender": {
            "INFANTRY": 8,
            "ARCHER": 4,
            "CAVALRY": 0
          }
        }
      },
      {
        "roundNumber": 2,
        "attackerState": {
          "INFANTRY": 47,
          "ARCHER": 29,
          "CAVALRY": 20
        },
        "defenderState": {
          "INFANTRY": 12,
          "ARCHER": 6,
          "CAVALRY": 0
        },
        "damageDealt": {
          "byAttacker": 1150,
          "byDefender": 280
        },
        "casualties": {
          "attacker": {
            "INFANTRY": 2,
            "ARCHER": 2,
            "CAVALRY": 1
          },
          "defender": {
            "INFANTRY": 8,
            "ARCHER": 4,
            "CAVALRY": 0
          }
        }
      },
      {
        "roundNumber": 3,
        "attackerState": {
          "INFANTRY": 45,
          "ARCHER": 27,
          "CAVALRY": 19
        },
        "defenderState": {
          "INFANTRY": 4,
          "ARCHER": 2,
          "CAVALRY": 0
        },
        "damageDealt": {
          "byAttacker": 950,
          "byDefender": 150
        },
        "casualties": {
          "attacker": {
            "INFANTRY": 3,
            "ARCHER": 2,
            "CAVALRY": 1
          },
          "defender": {
            "INFANTRY": 4,
            "ARCHER": 2,
            "CAVALRY": 0
          }
        }
      }
    ],
    "rewards": {
      "resources": {
        "WOOD": 100,
        "STONE": 50,
        "FOOD": 100,
        "GOLD": 25
      },
      "experience": 50,
      "claimedAt": "2026-10-31T16:00:01.000Z"
    },
    "playerAfter": {
      "level": 5,
      "exp": 1300,
      "expGained": 50
    },
    "resourcesAfter": {
      "WOOD": 4750,
      "STONE": 2840,
      "FOOD": 3900,
      "GOLD": 925
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:01.000Z"
  }
}
```

**Errors:**
- `INSUFFICIENT_ARMY` (400): Không đủ quân
- `NPC_NOT_FOUND` (404)
- `NPC_NOT_ACTIVE` (400)
- `INVALID_ARMY_COMPOSITION` (400): Army composition không hợp lệ

---

### 9.3. Get Battle History

**Endpoint:** `GET /battles`

**Authentication Required:** Yes

**Query Parameters:**
- `limit` (optional, default: 20): Number of battles to return
- `offset` (optional, default: 0): Pagination offset

**Response (200 OK):**
```json
{
  "data": {
    "battles": [
      {
        "id": "uuid",
        "npcName": "Bandit Camp",
        "npcLevel": 1,
        "result": "WIN",
        "totalRounds": 3,
        "casualties": {
          "INFANTRY": 8,
          "ARCHER": 5,
          "CAVALRY": 2
        },
        "rewards": {
          "WOOD": 100,
          "STONE": 50,
          "FOOD": 100,
          "GOLD": 25,
          "EXP": 50
        },
        "completedAt": "2026-10-31T16:00:01.000Z"
      }
    ],
    "pagination": {
      "total": 45,
      "limit": 20,
      "offset": 0,
      "hasMore": true
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 9.4. Get Battle Details

**Endpoint:** `GET /battles/:id`

**Authentication Required:** Yes

**Response (200 OK):**
```json
{
  "data": {
    "battle": {
      "id": "uuid",
      "cityId": "uuid",
      "npcEnemyId": "uuid",
      "npcName": "Bandit Camp",
      "npcLevel": 1,
      "status": "COMPLETED",
      "result": "WIN",
      "randomSeed": "seed-string-for-reproducibility",
      "combatConfigVersion": 1,
      "totalRounds": 3,
      "startedAt": "2026-10-31T16:00:00.000Z",
      "completedAt": "2026-10-31T16:00:01.000Z"
    },
    "armies": {
      "attacker": {
        "initial": {
          "INFANTRY": 50,
          "ARCHER": 30,
          "CAVALRY": 20
        },
        "remaining": {
          "INFANTRY": 42,
          "ARCHER": 25,
          "CAVALRY": 18
        },
        "casualties": {
          "INFANTRY": 8,
          "ARCHER": 5,
          "CAVALRY": 2
        }
      },
      "defender": {
        "initial": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        },
        "remaining": {
          "INFANTRY": 0,
          "ARCHER": 0,
          "CAVALRY": 0
        },
        "casualties": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        }
      }
    },
    "rounds": [
      {
        "roundNumber": 1,
        "attackerState": {
          "INFANTRY": 50,
          "ARCHER": 30,
          "CAVALRY": 20
        },
        "defenderState": {
          "INFANTRY": 20,
          "ARCHER": 10,
          "CAVALRY": 0
        },
        "damageDetails": {
          "attackerDamage": {
            "INFANTRY": {
              "target": "CAVALRY",
              "rawDamage": 0,
              "finalDamage": 0,
              "casualties": 0
            },
            "ARCHER": {
              "target": "INFANTRY",
              "rawDamage": 750,
              "finalDamage": 652,
              "casualties": 6
            },
            "CAVALRY": {
              "target": "ARCHER",
              "rawDamage": 600,
              "finalDamage": 571,
              "casualties": 9
            }
          },
          "defenderDamage": {
            "INFANTRY": {
              "target": "CAVALRY",
              "rawDamage": 400,
              "finalDamage": 364,
              "casualties": 2
            },
            "ARCHER": {
              "target": "INFANTRY",
              "rawDamage": 250,
              "finalDamage": 217,
              "casualties": 2
            }
          }
        },
        "casualties": {
          "attacker": {
            "INFANTRY": 3,
            "ARCHER": 1,
            "CAVALRY": 0
          },
          "defender": {
            "INFANTRY": 8,
            "ARCHER": 4,
            "CAVALRY": 0
          }
        }
      }
    ],
    "rewards": {
      "resources": {
        "WOOD": 100,
        "STONE": 50,
        "FOOD": 100,
        "GOLD": 25
      },
      "experience": 50,
      "claimedAt": "2026-10-31T16:00:01.000Z"
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 10. Quests

### 10.1. Get Active Quests

**Endpoint:** `GET /quests`

**Authentication Required:** Yes

**Query Parameters:**
- `status` (optional): ACTIVE, COMPLETED, CLAIMED

**Response (200 OK):**
```json
{
  "data": {
    "quests": [
      {
        "id": "uuid",
        "questCode": "BUILD_FIRST_SAWMILL",
        "name": "Build Your First Sawmill",
        "description": "Construct a Sawmill to start producing wood",
        "type": "BUILD",
        "status": "COMPLETED",
        "progress": {
          "current": 1,
          "target": 1
        },
        "objectives": [
          {
            "type": "BUILD",
            "buildingCode": "SAWMILL",
            "quantity": 1
          }
        ],
        "rewards": {
          "WOOD": 200,
          "GOLD": 50,
          "EXP": 25
        },
        "completedAt": "2026-10-20T12:00:00.000Z",
        "claimedAt": null
      },
      {
        "id": "uuid",
        "questCode": "TRAIN_10_INFANTRY",
        "name": "Train Infantry",
        "description": "Train 10 Infantry units",
        "type": "TRAIN",
        "status": "ACTIVE",
        "progress": {
          "current": 6,
          "target": 10
        },
        "objectives": [
          {
            "type": "TRAIN",
            "unitCode": "INFANTRY",
            "quantity": 10
          }
        ],
        "rewards": {
          "FOOD": 150,
          "GOLD": 30,
          "EXP": 40
        },
        "completedAt": null,
        "claimedAt": null
      }
    ]
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

### 10.2. Claim Quest Reward

**Endpoint:** `POST /quests/:id/claim`

**Authentication Required:** Yes

**Idempotency:** Supported

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "data": {
    "quest": {
      "id": "uuid",
      "questCode": "BUILD_FIRST_SAWMILL",
      "status": "CLAIMED",
      "completedAt": "2026-10-20T12:00:00.000Z",
      "claimedAt": "2026-10-31T16:00:00.000Z"
    },
    "rewards": {
      "resources": {
        "WOOD": 200,
        "GOLD": 50
      },
      "experience": 25
    },
    "playerAfter": {
      "level": 5,
      "exp": 1325,
      "expGained": 25
    },
    "resourcesAfter": {
      "WOOD": 4950,
      "STONE": 2840,
      "FOOD": 3900,
      "GOLD": 975
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

**Errors:**
- `QUEST_NOT_FOUND` (404)
- `QUEST_NOT_COMPLETED` (400): Quest chưa hoàn thành
- `QUEST_ALREADY_CLAIMED` (400): Đã claim rồi

---

## 11. Admin (Optional for MVP)

### 11.1. Update Game Config

**Endpoint:** `POST /admin/game-config`

**Authentication Required:** Yes (Admin role)

**Request:**
```json
{
  "config": {
    "version": 2,
    "status": "ACTIVE",
    "metadata": {},
    "progression": {},
    "civilizations": [],
    "resources": {},
    "buildings": {},
    "army": {},
    "combat": {},
    "npc_enemies": {},
    "quests": {},
    "game_limits": {}
  }
}
```

**Response (200 OK):**
```json
{
  "data": {
    "configVersion": {
      "id": "uuid",
      "version": 2,
      "status": "ACTIVE",
      "activatedAt": "2026-10-31T16:00:00.000Z"
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 12. Health Check

### 12.1. Health Check

**Endpoint:** `GET /health`

**Authentication Required:** No

**Response (200 OK):**
```json
{
  "status": "ok",
  "timestamp": "2026-10-31T16:00:00.000Z",
  "uptime": 86400,
  "services": {
    "database": "ok",
    "cache": "ok"
  }
}
```

---

## 13. Rate Limiting

### 13.1. Rate Limit Headers

All responses include rate limit information:

```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1698768000
```

### 13.2. Rate Limits

| Endpoint | Limit |
|---|---|
| `/auth/login` | 5 requests per 15 minutes per IP |
| `/auth/register` | 3 requests per hour per IP |
| `/battles/npc` | 10 requests per minute per user |
| Other authenticated endpoints | 100 requests per minute per user |

**Response when rate limited (429 Too Many Requests):**
```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Too many requests. Please try again later.",
    "details": {
      "retryAfter": 60
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 14. Idempotency

### 14.1. Idempotency Key

For state-changing operations (POST, PUT, DELETE), clients should include an `Idempotency-Key` header:

```http
POST /buildings
Authorization: Bearer <token>
Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000
Content-Type: application/json

{
  "buildingCode": "QUARRY",
  "gridX": 6,
  "gridY": 2
}
```

### 14.2. Idempotency Behavior

- If the same `Idempotency-Key` is used within 24 hours, the server returns the cached response
- The response will include `X-Idempotent-Replay: true` header
- Idempotency keys expire after 24 hours

**Example replay response:**
```http
HTTP/1.1 201 Created
X-Idempotent-Replay: true
Content-Type: application/json

{
  "data": {
    "building": {
      "id": "uuid",
      "buildingCode": "QUARRY",
      ...
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-10-31T16:00:00.000Z"
  }
}
```

---

## 15. Pagination

### 15.1. Pagination Parameters

For list endpoints:

- `limit`: Number of items per page (default: 20, max: 100)
- `offset`: Number of items to skip (default: 0)

**Example:**
```http
GET /battles?limit=20&offset=40
```

### 15.2. Pagination Response

```json
{
  "data": {
    "items": [],
    "pagination": {
      "total": 150,
      "limit": 20,
      "offset": 40,
      "hasMore": true
    }
  }
}
```

---

## 16. Filtering and Sorting

### 16.1. Filter Parameters

Some endpoints support filtering:

```http
GET /buildings?status=ACTIVE
GET /quests?status=COMPLETED
GET /world/npcs?level=3
```

### 16.2. Sort Parameters

```http
GET /battles?sort=-completedAt
GET /quests?sort=status,createdAt
```

- Prefix with `-` for descending order
- Multiple sort fields separated by comma

---

## 17. Webhooks (Future)

MVP không hỗ trợ webhooks. Planned for future versions:

- Construction completion notification
- Training completion notification
- Attack notification (for PvP)

---

## 18. API Versioning

### 18.1. Version Strategy

- Version included in URL: `/api/v1`
- Breaking changes require new version: `/api/v2`
- Non-breaking changes can be added to existing version

### 18.2. Deprecation

When an API version is deprecated:

- Response includes `X-API-Deprecated: true` header
- Response includes `X-API-Sunset` header with date
- Minimum 6 months notice before shutdown

---

## 19. Security

### 19.1. HTTPS Only

All API requests must use HTTPS. HTTP requests are redirected to HTTPS.

### 19.2. CORS

Allowed origins configured per environment:

- Development: `http://localhost:*`
- Production: `https://yourdomain.com`

### 19.3. Authentication Flow

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant DB

    Client->>API: POST /auth/login
    API->>DB: Verify credentials
    DB-->>API: User data
    API-->>Client: Access token + Refresh token

    Client->>API: GET /city (with access token)
    API->>DB: Query city data
    DB-->>API: City data
    API-->>Client: City response

    Note over Client,API: Access token expires

    Client->>API: POST /auth/refresh (with refresh token)
    API->>DB: Verify refresh token
    DB-->>API: Valid
    API-->>Client: New access token + refresh token
```

### 19.4. Token Expiration

- Access token: 1 hour
- Refresh token: 30 days
- Refresh tokens are single-use (rotated on each refresh)

---

## 20. Testing

### 20.1. Test Endpoints (Development Only)

**Endpoint:** `POST /test/reset-player`

Reset player to initial state (available only in development environment).

**Endpoint:** `POST /test/advance-time`

Advance server time for testing (available only in development environment).

---

## 21. Implementation Checklist

Backend implementation priority:

- [ ] Authentication endpoints (register, login, refresh, logout)
- [ ] Player profile endpoint
- [ ] Civilization list and selection
- [ ] City overview and map
- [ ] Resource management
- [ ] Building list, build, upgrade
- [ ] Construction queue
- [ ] Army list and training
- [ ] Training queue
- [ ] NPC list
- [ ] Battle system
- [ ] Battle history
- [ ] Quest list and claim
- [ ] Error handling middleware
- [ ] Rate limiting
- [ ] Idempotency handling
- [ ] API documentation (Swagger/OpenAPI)
- [ ] Integration tests

---

## 22. API Documentation Tools

### 22.1. Swagger/OpenAPI

API should be documented using OpenAPI 3.0 specification.

Swagger UI available at: `/api/docs`

### 22.2. Postman Collection

A Postman collection should be provided for manual testing.

---

## Appendix A: Complete Error Code Reference

| Code | HTTP | Description |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid authentication |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 400 | Request validation failed |
| `EMAIL_ALREADY_EXISTS` | 400 | Email already registered |
| `USERNAME_ALREADY_EXISTS` | 400 | Username already taken |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `ACCOUNT_BLOCKED` | 403 | Account has been blocked |
| `INVALID_TOKEN` | 401 | Token invalid or expired |
| `TOKEN_REVOKED` | 401 | Token has been revoked |
| `CIVILIZATION_ALREADY_SELECTED` | 400 | Cannot change civilization |
| `CIVILIZATION_NOT_FOUND` | 404 | Invalid civilization ID |
| `CIVILIZATION_NOT_ACTIVE` | 400 | Civilization not available |
| `INSUFFICIENT_RESOURCES` | 400 | Not enough resources |
| `QUEUE_FULL` | 400 | Construction/training queue full |
| `INVALID_POSITION` | 400 | Invalid grid position |
| `BUILDING_OVERLAP` | 400 | Building overlaps existing |
| `OUT_OF_BOUNDS` | 400 | Position outside map |
| `PREREQUISITE_NOT_MET` | 400 | Requirements not met |
| `BUILDING_LIMIT_REACHED` | 400 | Max building count reached |
| `BUILDING_NOT_BUILDABLE` | 400 | Cannot build this type |
| `BUILDING_NOT_FOUND` | 404 | Building doesn't exist |
| `BUILDING_MAX_LEVEL` | 400 | Already at max level |
| `INVALID_QUANTITY` | 400 | Invalid unit quantity |
| `ARMY_SIZE_EXCEEDED` | 400 | Exceeds max army size |
| `TRAINING_BUILDING_NOT_FOUND` | 400 | Training building missing |
| `TRAINING_BUILDING_NOT_ACTIVE` | 400 | Building not ready |
| `INSUFFICIENT_ARMY` | 400 | Not enough units |
| `NPC_NOT_FOUND` | 404 | NPC doesn't exist |
| `NPC_NOT_ACTIVE` | 400 | NPC not available |
| `INVALID_ARMY_COMPOSITION` | 400 | Invalid army setup |
| `QUEST_NOT_FOUND` | 404 | Quest doesn't exist |
| `QUEST_NOT_COMPLETED` | 400 | Quest not finished |
| `QUEST_ALREADY_CLAIMED` | 400 | Reward already claimed |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Server error |

---

**End of API Specification v1.0**

## Progression and research

Rules are in `docs/PROGRESSION_RULES.md`. A refused action returns `PREREQUISITE_NOT_MET` with the
missing conditions in `message`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/progression` | Age, glory, next-Age requirements, what can be built and why not, active queues, and the units this civilization can train: `code, name, line, tier, art, stats, cost, durationPerUnit, requirements, canTrain` |
| POST | `/progression/advance` | Advance to the next Age |
| GET | `/world/npcs` | Camps with `age`, `recommended`, `cooldownRemainingSeconds`, tile `x`/`y`, `distance` and `secondsOneWay` for this city |
| GET | `/world/marches` | The player's tile, march rules, marches under way and unseen battle reports |
| POST | `/world/marches` | Send units to a camp: `{ npcEnemyId, units: { CODE: quantity } }`. Replaces `POST /battles/initiate`, which is gone |
| POST | `/world/marches` | Raid a city: `{ targetCityId, units }` |
| GET | `/world/marches/targets` | War Room: nearest cities, with `block` (why not, if not), `cooldownSeconds`, `distance` |
| POST | `/world/marches/:id/seen` | Mark a march's battle report as shown |
| GET | `/world/cities?x0&y0&x1&y1` | Cities in a tile rectangle, with owner and activity |
| GET | `/items` | Items the city holds |
| POST | `/items/:code/use` | Use one: `{ target }` names the queue for a speed-up (`construction`, `research`, `training`) |
| GET | `/research` | Technologies with level, cost, duration and requirements |
| POST | `/research/:code` | Start researching the next level |

`GET /city/map` now also returns `map.age`, and `building.construction` while a building is under work.

## Heroes

All require authentication.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/heroes` | | Heroes, tavern level and slots, guests for hire, equipment owned |
| POST | `/heroes/recruit` | `{ offerKey }` | Costs gold; needs a tavern and a free slot |
| POST | `/heroes/:id/assign` | `{ power?, command?, physique?, intelligence? }` | Spends unassigned points |
| POST | `/heroes/:id/troops` | `{ troops }` | The hero's default soldiers, up to their capacity; `{}` clears them |
| POST | `/heroes/:id/equip` | `{ itemCode }` | Swaps out what's in that slot; not while marching |
| POST | `/heroes/:id/unequip/:slot` | | Not while marching |
| POST | `/heroes/:id/rename` | `{ name }` | 2 to 20 characters; not the main hero |
| POST | `/heroes/:id/skills` | `{ itemCode, slot? }` | Reads a skill book: a new skill goes into `slot` (an open, empty one) at level 1; a known skill goes up one level (max 5) and `slot` is ignored. The book is used up |
| POST | `/heroes/:id/skills/:slot/forget` | | Empties a skill slot |
| POST | `/heroes/:id/belt` | `{ itemCode, slot, quantity }` | Moves potions from the store to one of 6 belt slots, 50 per slot |
| POST | `/heroes/:id/belt/:slot/unload` | | Returns a belt slot's potions to the store |
| POST | `/heroes/:id/drink` | `{ slot }` or `{ itemCode }` | Drinks one potion now, from the belt or the store |
| DELETE | `/heroes/:id` | | Not the main hero or while marching; returns equipment and belt potions |

`POST /world/marches` now requires `heroIds`: 1 to 3 free heroes of this city, able to lead the soldiers sent.

## Guilds, zones and outposts

All require authentication.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/guilds` | | The player's guild, or the guilds they could join |
| POST | `/guilds` | `{ name }` | Costs gold |
| POST | `/guilds/:id/join` | | Same civilization, room left |
| POST | `/guilds/leave` | | The last member closes the guild |
| POST | `/guilds/kick/:playerId` | | Leader |
| POST | `/guilds/donate` | `{ amount }` | Gold into the treasury |
| POST | `/guilds/upgrade` | | Leader, paid from the treasury |
| GET | `/zones` | | Every zone and outpost, with what the player can do about each |
| POST | `/zones/:code/declare` | | Leader, paid from the treasury |
| GET | `/sieges` | | Every famous city and capital: holder, garrison, towers, centre HP, tribute, any siege, the last result, `declareBlock` |
| POST | `/sieges/:code/declare` | | Leader, paid from the treasury; `code` is the trade place code |
| POST | `/outposts` | `{ zoneCode }` | Takes the free plot nearest home |
| POST | `/outposts/:id/collect` | | |
| POST | `/outposts/:id/reinforce` | `{ amount }` | Loyalty points, paid in gold |
| POST | `/outposts/:id/garrison` | `{ units }` | From the city |
| POST | `/outposts/:id/recall` | `{ units }` | Back to the city |

`POST /world/marches` also takes `zoneWarId` to join a war (a zone war or a siege) or `outpostId` to attack an outpost. `GET /world/marches` adds `launchPoints`, and a march may have status `RALLIED` while it waits for a war to start.

## Battles by hand

All require authentication. Off unless `combat.field.enabled` is true in the game config; while off, a march fights the moment it arrives, with the computer leading both sides.

When a march reaches an NPC camp, another player's city on a raid (`PLUNDER`), or another player's outpost (`OUTPOST`), and its player is looking, it takes status `ENGAGED` and waits `combat.field.choice_seconds` (30). `GET /world/marches` gives each such march a `choiceUntil`. If nobody chooses in time the fight is resolved automatically. A raid waiting this way still shows as incoming to the city raided, and that city looking after `choiceUntil` settles it too.

A raid has a player on both sides, so while the live battle socket is up (see Wars fought live) it is fought live rather than by checkpoints. The city raided looking first also makes it wait, and in `GET /world/marches` each of its `incoming` entries carries `kind`, `status`, `attackerCity`, `choiceUntil` (while it may still take command), `liveBattleId` (while it is being fought live) and `canDefend`. Whichever player takes command first opens the battle: the raider with `POST /world/marches/:id/battle`, which then answers `{ live }` (a live battle entry as in `GET /world/live`) instead of a battle, or the city with `POST /world/marches/:id/defend`. The other may join it on the socket any time it runs; a side whose player isn't there is fought by the computer. The raider's squads have the march id as `owner`, the city's soldiers and heroes `city:<cityId>`; walls and towers belong to nobody. `POST /world/marches/:id/battle/auto` is refused once it is fought live. When it ends it is booked like any raid, with `mode: "LIVE"` on both reports. The city can't take command once the raider has opened a battle by checkpoints (only while the socket is down), nor after `choiceUntil`; leaving it is letting the computer defend. Without the socket a raid is fought as before, the city raided looking first getting the instant fight.

The battle itself runs in `packages/battle-engine`: fixed ticks (10 a second), whole numbers, a seeded generator. The client runs it to draw the fight; the server replays the commands it is sent and only its own result counts.

Every battle nobody commands runs in the same engine with the computer leading both sides: a camp, raid or outpost attack nobody took command of, and a war while `combat.live` is off. Its report has `mode: "AUTO"`, `seconds` (how long the battle lasted) and `totalRounds: 0`; a commanded battle has `mode: "FIELD"`, a live war `mode: "LIVE"`.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/world/marches/:id/battle` | | `{ marchStatus, choiceUntil, battle }`; `battle` is null until opened |
| POST | `/world/marches/:id/battle` | | Take command. Returns the battle: `setup` (seed, both armies, rules), `state`, `log`, `tick`, `hash`, `deadlineAt`. Calling again returns the same battle, so a reload can resume |
| POST | `/world/marches/:id/battle/commands` | `{ commands, uptoTick, handOver? }` | A checkpoint. Replays `commands` up to `uptoTick` and returns `{ tick, hash, result, state }`; once the battle has a result the response also carries `outcome` and the march `report` |
| POST | `/world/marches/:id/battle/auto` | | Don't command it. Before the battle is opened the computer fights the whole battle at once; after, it finishes from the last checkpoint |

A command is `{ tick, type, squadIds, x?, y?, targetId?, skill? }` with `type` one of `MOVE`, `ATTACK`, `HOLD`, `STOP`, `RETREAT`, `CAST`. Squad ids are the indexes in `state.squads`: the player's squads first, in `setup.attacker` order. The side is always the player's; orders for enemy squads are ignored.

Heroes who march with the army take the field in person, each as a squad with `heroId` (the hero and its bodyguard), after the soldiers. Each has `mp`, `maxMp` and `skills` (its active skills, in slot order, each with `mp`, `cooldownTicks`, `durationTicks`, `radius`, `attackPermille`, `defensePermille`, `healPermille` and an optional `troop`). `CAST` takes the one hero in `squadIds`, `skill` (an index in its skills) and the point `x, y`; a point beyond `rules.castRange` from the hero lands at the edge of that reach. It is ignored without the mana or while the skill is cooling down. Every friendly squad inside the circle (of the skill's `troop` type, if it has one) gains the bonus for `durationTicks`, or is healed by `healPermille` of its full strength; casting the same skill again on a squad replaces its earlier effect. On the field, heroes cast nothing by themselves until the player hands over. Afterwards each hero keeps the health and mana it ended with, and one who fell goes home wounded.

On a raid by hand, the defending city's best heroes at home (up to `heroes.max_per_march`, not wounded) fight in person on the computer's side and cast their skills when it pays. The city's own defences stand on the field as the defender's structures: with at least one Wall piece built, a wall across the field at `buildings.defense.field.x_percent` of its width, cut into `segments` stretches (`WALL`) each with `wall_hp_per_piece` × pieces ÷ segments health, and the gate (`GATE`) in the middle with `gate_hp_per_gate` × gates (no gate built, the middle is wall too). Behind it stand up to `max_towers` towers (`TOWER`) sharing `tower_hp` and `tower_attack` per Watch Tower. They work as in a siege (soldiers bleed at the wall, siege engines break it, shots fly over), but there is no centre: a raid is won by beating the soldiers at home, and walls alone hold nothing, so a city with nobody home still falls at once. The same goes for a raid nobody commands. The city loses only the soldiers that died in the battle.

On an outpost attack by hand the outpost's garrison takes the field under the computer. It keeps what survives; with nobody left the outpost is taken or razed as before.

Rules the server enforces on a checkpoint:

- `tick` of every command must be at or after the last checkpoint and before `uptoTick`: history can't be rewritten.
- `uptoTick` may not be ahead of the wall clock (two seconds of slack), nor past the time limit.
- Sending an `uptoTick` already reached changes nothing and returns the current checkpoint.
- Compare the returned `hash` with the client's own at that tick; if they differ, reload from `GET .../battle`.
- `handOver: true` gives the rest of the fight to the computer. So does passing `deadlineAt` (time limit plus `combat.field.grace_seconds`) without finishing: the server resolves from the last checkpoint.

The time limit is 3 minutes (`maxTicks` 1800); when it runs out the camp has held and the march is defeated. A squad ordered to `RETREAT` that reaches its own edge leaves the field alive. Any engine default can be overridden under `combat.field.rules`. How heroes are put on the field is set under `combat.field.hero`: a hero takes the field with a bodyguard of `guard` (20) heads sharing its current health times `hp_scale` (1), each striking with `attack_base` (15) plus `attack_per_power` (0.4) per power and guarding with `defense_base` (5) plus `defense_per_physique` (0.25) per physique. Skills are set under `combat.field.skills`: `scale` (3) times the skill's listed effect times its level, at most `max_permille` (800, that is +80%), lasting `duration_seconds` (15), ready again after `cooldown_seconds` (30), within `radius` (250). A skill's `hp` effect becomes a heal.

## Wars fought live

Off unless `combat.live.enabled` is true; while off, a zone war or siege is settled at a glance when it starts, as before.

When a war's start time comes, the server opens a battle and runs it itself at 10 ticks a second, up to `combat.live.max_seconds` (600; 300 in fast-test). The war's status is `LIVE` until it is over, then `DONE`. Every army that rallied takes the field on its side, each as its own squads marked with the march as `owner`. The defenders also get the place's garrison and, in a siege, the city itself: a wall across the whole field at `sieges.wall.x_percent` of its width, cut into `sieges.wall.segments` stretches (`WALL`, with `span` the half-length of each) with the gate (`GATE`) in the middle; behind it the towers (`TOWER`, which shoot whoever comes in range) and the centre (`CENTER`). Walls take `sieges.sizes.*.wall_hp` and the gate `gate_hp`. The attacker wins by knocking down the centre or by destroying every defending army; walls and towers don't hold the field on their own. If time runs out, the defence wins.

Nobody walks through a standing stretch of wall or the gate, from either side: squads stop `wallThickness` (30) from its line, so soldiers can strike the wall but not the enemy pressed against its far side. Shots fly over. A fallen stretch is an opening anyone may pass, and the engine routes squads through the nearest one. Shut out with no opening, an army heads for the gate and breaks it. Siege engines (units with `building_damage`) strike walls, towers and the centre for their building damage; everyone else hits walls, the gate and the centre `combat.field.rules.wallDivisor` (300) times weaker than they hit soldiers. Squads with nothing to do never go for a wall on their own.

With `combat.live.enabled` off, a war is settled the first time anyone looks after its start: the same battle, on the same field, with the computer commanding every army, and reports with `mode: "AUTO"`. A siege's `siegeReport` (and each report's `siege`) adds `walls`, `breaches` and `gateDown` to the towers and centre.

While a war is `LIVE`, armies can still be sent to it if they arrive before it ends; they march in at their side's edge. An army whose player isn't connected is fought by the computer. A player who connects takes command of their own armies, and gives them back by disconnecting or with `release`. To leave the field, order `RETREAT`: a squad that reaches its own edge gets away and goes home with the rest.

| Method | Path | Notes |
|---|---|---|
| GET | `/world/live` | Live battles the player has an army in, and wars their guild is fighting: `{ battleId, warId, marchId, kind, placeName, side, watchSide, endsAt, tick, maxTicks }[]`. `kind` is `ZONE`, `SIEGE` or `RAID`; `side` is `ATTACK`, `DEFEND` or `WATCH` (nothing of theirs on the field), `watchSide` the side they see it from |
| POST | `/world/marches/:id/defend` | The city raided takes command of its defence (see Battles by hand). Returns a live battle entry |
| WS | `/live?token=<access token>` | The battle itself. Closes with code 4001 if the token is not valid |

Messages from the client, as JSON:

- `{ t: 'watch', battleId }`: join a battle the player has an army in. The reply is a `snapshot`. If that battle is already over, a player who had an army in it gets its `end` instead. A member of the attacking guild or of the guild holding the place may watch a war with no army in it: their snapshot has `watching: true`, no owners and their guild's side; their orders and `release` are ignored.
- `{ t: 'order', order }`: `order` is a command as for battles by hand, minus `tick`, plus an optional `owner` (one of the player's own armies). The server applies it on its next tick. At most `combat.live.orders_per_second` (20) are accepted per connection.
- `{ t: 'release' }`: hand the player's armies to the computer.
- `{ t: 'resync' }`: ask for a fresh `snapshot`.

Messages from the server:

- `{ t: 'snapshot', battle: { id, warId, marchId, kind, placeName, state, hash, openedAt, endsAt, serverNow, mySide, myOwners, watching } }`
- `{ t: 'frame', upto, commands, hash }`: the commands applied since the last frame (`{ tick, command }`) and the fingerprint at `upto`. A client steps its copy of the battle from its tick to `upto` with these commands, with the computer commanding both sides (it leaves alone every army in `state.commanders`). If the hash doesn't match, it asks to `resync`. The commands include the server's own `JOIN` (an army arriving) and `COMMAND` (a player taking or giving up command).
- `{ t: 'joined', owner }`: another of the player's armies has arrived and is theirs to command.
- `{ t: 'end', result, reports, side? }`: `result` is from the attacker's side; `reports` holds each of the player's marches' reports (for the city raided, its defence report under `city:<cityId>`; for a watcher, nothing). Sent after the end to a player who comes back, it carries `side` when that is not the attacker's.
- `{ t: 'error', message }`

The battle's state is saved to `live_battles` every `combat.live.save_every_seconds` (5). After a restart the server carries on from there, with the computer commanding everyone until their players reconnect. When the battle is over, each army is booked from its own part of the fight: survivors, losses, kills, its heroes' health and mana, experience and carnage. Its report carries `mode: 'LIVE'`. The place then changes hands or not, as before.

## Trade

All require authentication.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/trade` | | Trade post, places, goods, merchants and where each can go, merchants for hire |
| POST | `/trade/hire` | `{ offerKey }` | Costs gold |
| POST | `/trade/merchants/:id/load` | `{ gold }` | At home |
| POST | `/trade/merchants/:id/unload` | `{ gold }` | At home; refused beyond free storage |
| POST | `/trade/merchants/:id/buy` | `{ good, quantity }` | What the current place sells, with the gold carried |
| POST | `/trade/merchants/:id/sell` | | Everything carried; famous cities only |
| POST | `/trade/merchants/:id/travel` | `{ place }` | A place code within reach, or `HOME` |

## Religion

All require authentication.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/religion` | | Territory, own temples and missionaries, everyone's temples, cities to tax |
| POST | `/religion/hire` | `{ offerKey }` | Costs gold |
| POST | `/religion/missionaries/:id/assign` | `{ pray?, missionize?, defame?, pious? }` | Spends points |
| POST | `/religion/temples` | `{ x, y, missionaryId }` | On your own land |
| POST | `/religion/temples/:id/assign` | `{ missionaryId }` | `null` to withdraw |
| POST | `/religion/temples/:id/worship` | `{ type }` | `SLOW`, `NORMAL` or `FAST` |
| POST | `/religion/temples/:id/defame` | `{ missionaryId }` | Another civilization's temple, within reach |
| POST | `/religion/temples/:id/destroy` | | Your own, or a rival's at zero spirit on your land |
| POST | `/religion/tax/:cityId` | | A rival city on your land |

## Defences

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/buildings/defense` | `{ buildingCode, gridX, gridY }` | `WALL`, `WATCH_TOWER` or `GATE`. Stands at once, with no queue. Coordinates may be in the ring around the 10x10 city. |
| DELETE | `/buildings/:id` | | Defence pieces only; refunds part of the cost |

`GET /city/map` now includes the ring's tiles, marked `outer`.

## Player overview

| Method | Path | Notes |
|---|---|---|
| GET | `/players/me/overview` | The profile behind the HUD's avatar: level and experience, glory and rank among all players, age, guild, territory, the city's buildings, defences, outposts and temples, soldiers at home, marching and stationed, heroes, and the record of camps, raids and defences won and lost |
| POST | `/players/me/loyalty/donate` | Gold for loyalty, once per `loyalty.donate_cooldown_seconds` |

`GET /players/me/overview` also returns `population`, `loyalty` and `title` (military rank and Carnage).
