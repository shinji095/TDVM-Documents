# PROJECT CIVILIZATION
# DEVELOPMENT GUIDE

- **Version:** 1.0
- **Status:** MVP Development
- **Last Updated:** 2026-10-31
- **Target Audience:** Developers, AI Coding Agents
- **Related Documents:** `GDD.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API_SPEC.md`

---

## Table of Contents

1. [Getting Started](#1-getting-started)
2. [Development Environment Setup](#2-development-environment-setup)
3. [Project Structure](#3-project-structure)
4. [Coding Conventions](#4-coding-conventions)
5. [Git Workflow](#5-git-workflow)
6. [Backend Development](#6-backend-development)
7. [Frontend Development](#7-frontend-development)
8. [Database Management](#8-database-management)
9. [Testing Guide](#9-testing-guide)
10. [Debugging Tips](#10-debugging-tips)
11. [Common Issues & Solutions](#11-common-issues--solutions)
12. [Deployment](#12-deployment)

---

## 1. Getting Started

### 1.1. Prerequisites

**Required:**
- Node.js 18+ (LTS recommended)
- npm 9+ or yarn 1.22+
- PostgreSQL 14+
- Git 2.30+
- Docker 20+ (optional, for containerized development)
- Visual Studio Code (recommended) or your preferred IDE

**Optional:**
- Docker Compose (for easier setup)
- Postman or Insomnia (for API testing)
- pgAdmin or DBeaver (for database management)

### 1.2. System Requirements

**Minimum:**
- CPU: 2 cores
- RAM: 4 GB
- Disk: 10 GB free space

**Recommended:**
- CPU: 4+ cores
- RAM: 8+ GB
- Disk: 20+ GB free space (for dependencies and assets)

### 1.3. Quick Start

```bash
# Clone the repository
git clone https://github.com/your-org/project-civilization.git
cd project-civilization

# Install dependencies for backend
cd apps/game-api
npm install

# Install dependencies for frontend
cd ../web-game
npm install

# Setup database
cd ../../
npm run db:setup

# Start development servers
npm run dev
```

---

## 2. Development Environment Setup

### 2.1. Install Node.js

**Using nvm (recommended):**

```bash
# Install nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# Install Node.js LTS
nvm install --lts
nvm use --lts

# Verify installation
node --version  # Should be 18.x or higher
npm --version   # Should be 9.x or higher
```

**Using direct download:**
- Download from https://nodejs.org/
- Install the LTS version

### 2.2. Install PostgreSQL

**macOS (using Homebrew):**
```bash
brew install postgresql@14
brew services start postgresql@14

# Create database user
createuser -s postgres
```

**Ubuntu/Debian:**
```bash
sudo apt update
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Create database user
sudo -u postgres createuser --superuser $USER
```

**Windows:**
- Download installer from https://www.postgresql.org/download/windows/
- Follow installation wizard
- Remember the password for the postgres user

### 2.3. Install Docker (Optional)

**macOS:**
```bash
brew install --cask docker
```

**Ubuntu:**
```bash
sudo apt install docker.io docker-compose
sudo systemctl start docker
sudo systemctl enable docker
sudo usermod -aG docker $USER
```

**Windows:**
- Download Docker Desktop from https://www.docker.com/products/docker-desktop

### 2.4. IDE Setup (Visual Studio Code)

**Recommended Extensions:**

```json
{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "prisma.prisma",
    "ms-vscode.vscode-typescript-next",
    "orta.vscode-jest",
    "humao.rest-client",
    "christian-kohler.path-intellisense",
    "visualstudioexptteam.vscodeintellicode",
    "editorconfig.editorconfig",
    "mikestead.dotenv"
  ]
}
```

**VS Code Settings:**

Create `.vscode/settings.json`:

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true
  },
  "typescript.preferences.importModuleSpecifier": "relative",
  "typescript.updateImportsOnFileMove.enabled": "always",
  "[prisma]": {
    "editor.defaultFormatter": "Prisma.prisma"
  }
}
```

---

## 3. Project Structure

### 3.1. Monorepo Structure

```
project-civilization/
├── apps/
│   ├── game-api/              # NestJS Backend
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── common/        # Shared utilities
│   │   │   ├── config/        # Configuration
│   │   │   ├── database/      # Prisma setup
│   │   │   └── modules/       # Feature modules
│   │   │       ├── auth/
│   │   │       ├── player/
│   │   │       ├── city/
│   │   │       ├── resource/
│   │   │       ├── building/
│   │   │       ├── army/
│   │   │       ├── battle/
│   │   │       ├── quest/
│   │   │       └── world/
│   │   ├── test/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── nest-cli.json
│   │
│   └── web-game/              # Phaser 3 Frontend
│       ├── src/
│       │   ├── main.ts
│       │   ├── app/
│       │   ├── game/
│       │   │   ├── config/
│       │   │   ├── scenes/
│       │   │   ├── map/
│       │   │   ├── entities/
│       │   │   └── systems/
│       │   ├── ui/
│       │   ├── services/
│       │   │   └── api/
│       │   ├── stores/
│       │   ├── types/
│       │   └── assets/
│       ├── public/
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       └── vite.config.ts
│
├── packages/                   # Shared packages (optional)
│   └── shared/
│       └── types/             # Shared TypeScript types
│
├── docs/                      # Documentation
│   ├── GDD.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API_SPEC.md
│   ├── DEVELOPMENT_GUIDE.md
│   └── GAME_CONFIG.seed.json
│
├── docker/                    # Docker configurations
│   ├── Dockerfile.api
│   ├── Dockerfile.web
│   └── nginx.conf
│
├── scripts/                   # Utility scripts
│   ├── setup.sh
│   ├── seed-db.sh
│   └── deploy.sh
│
├── .github/                   # GitHub workflows
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
│
├── docker-compose.yml
├── docker-compose.dev.yml
├── .gitignore
├── .editorconfig
├── .prettierrc
├── .eslintrc.js
├── package.json
├── turbo.json                 # If using Turborepo
└── README.md
```

### 3.2. Module Structure (Backend)

Each module follows this structure:

```
modules/
└── building/
    ├── building.module.ts         # Module definition
    ├── building.controller.ts     # HTTP endpoints
    ├── building.service.ts        # Business logic
    ├── construction.service.ts    # Sub-service
    ├── dto/
    │   ├── create-building.dto.ts
    │   ├── upgrade-building.dto.ts
    │   └── building-response.dto.ts
    ├── entities/
    │   └── building.entity.ts     # Domain model (optional)
    ├── guards/
    │   └── building-ownership.guard.ts
    ├── building.service.spec.ts   # Unit tests
    └── building.controller.spec.ts
```

### 3.3. Scene Structure (Frontend)

```
game/scenes/
├── BootScene.ts              # Initial boot, load config
├── PreloadScene.ts           # Load assets
├── LoginScene.ts             # Login screen
├── CivilizationSelectScene.ts # Civilization selection
├── CityScene.ts              # Main city view
├── WorldScene.ts             # World map
├── BattleScene.ts            # Battle visualization
└── UIScene.ts                # Overlay UI
```

---

## 4. Coding Conventions

### 4.1. General Principles

1. **KISS (Keep It Simple, Stupid)**: Prefer simple solutions over complex ones
2. **DRY (Don't Repeat Yourself)**: Extract common logic into reusable functions
3. **YAGNI (You Aren't Gonna Need It)**: Don't add features until they're needed
4. **Separation of Concerns**: Each module/file should have a single responsibility
5. **Server Authority**: All game state changes must be validated server-side

### 4.2. Naming Conventions

**Variables and Functions:**
```typescript
// camelCase for variables and functions
const playerLevel = 5;
const experiencePoints = 1250;

function calculateRequiredExp(level: number): number {
  return Math.ceil(100 * Math.pow(level, 1.5));
}
```

**Classes and Interfaces:**
```typescript
// PascalCase for classes and interfaces
class BuildingService {
  constructor() {}
}

interface PlayerResponse {
  id: string;
  username: string;
  level: number;
}

// Use 'I' prefix only if there's ambiguity
interface IRepository {
  save(): Promise<void>;
}
```

**Constants:**
```typescript
// UPPER_SNAKE_CASE for constants
const MAX_ARMY_SIZE = 5000;
const DEFAULT_STORAGE_CAPACITY = 3000;
const BUILDING_QUEUE_LIMIT = 1;
```

**Enums:**
```typescript
// PascalCase for enum names, UPPER_SNAKE_CASE for values
enum BuildingCategory {
  CORE = 'CORE',
  RESOURCE = 'RESOURCE',
  MILITARY = 'MILITARY',
  ECONOMY = 'ECONOMY',
}

enum QuestStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  CLAIMED = 'CLAIMED',
}
```

**Files and Folders:**
```
// kebab-case for files
player.service.ts
building-construction.service.ts
army-training.controller.ts

// kebab-case for folders
src/modules/resource-production/
src/game/combat-engine/
```

### 4.3. TypeScript Guidelines

**Use strict types:**
```typescript
// ✅ Good
function addResources(
  current: number,
  amount: number,
  capacity: number
): number {
  return Math.min(current + amount, capacity);
}

// ❌ Bad
function addResources(current, amount, capacity) {
  return Math.min(current + amount, capacity);
}
```

**Avoid any:**
```typescript
// ✅ Good
interface BuildingConfig {
  code: string;
  cost: Record<string, number>;
}

function loadConfig(): BuildingConfig {
  // ...
}

// ❌ Bad
function loadConfig(): any {
  // ...
}
```

**Use optional chaining and nullish coalescing:**
```typescript
// ✅ Good
const playerLevel = player?.level ?? 1;
const buildingLevel = city?.buildings?.find(b => b.code === 'SAWMILL')?.level ?? 0;

// ❌ Bad
const playerLevel = player && player.level ? player.level : 1;
```

### 4.4. Error Handling

**Backend:**
```typescript
// Use custom exceptions
import { BadRequestException, NotFoundException } from '@nestjs/common';

// ✅ Good
if (!building) {
  throw new NotFoundException('Building not found');
}

if (resources.wood < cost.wood) {
  throw new BadRequestException('Insufficient wood');
}

// ❌ Bad
if (!building) {
  throw new Error('Not found');
}
```

**Frontend:**
```typescript
// Handle API errors gracefully
try {
  const response = await buildingApi.upgrade(buildingId);
  showSuccessMessage('Building upgrade started');
} catch (error) {
  if (error.response?.status === 400) {
    showErrorMessage(error.response.data.error.message);
  } else {
    showErrorMessage('An unexpected error occurred');
  }
}
```

### 4.5. Comments and Documentation

**JSDoc for public APIs:**
```typescript
/**
 * Calculates resource production over time
 * @param buildingLevel - Current level of the production building
 * @param baseProduction - Base production per hour at level 1
 * @param elapsedSeconds - Time elapsed since last update
 * @returns Total production amount
 */
function calculateProduction(
  buildingLevel: number,
  baseProduction: number,
  elapsedSeconds: number
): number {
  const levelMultiplier = Math.pow(1.5, buildingLevel - 1);
  const productionPerHour = baseProduction * levelMultiplier;
  return (productionPerHour * elapsedSeconds) / 3600;
}
```

**Inline comments for complex logic:**
```typescript
// Calculate casualties based on accumulated damage
// Damage carries over to next round if not enough to kill a full unit
const casualties = Math.floor(accumulatedDamage / unitHP);
const remainingDamage = accumulatedDamage - casualties * unitHP;
```

**Don't comment obvious code:**
```typescript
// ❌ Bad
// Increment level by 1
level = level + 1;

// ✅ Good
level += 1;
```

### 4.6. Code Formatting

Use Prettier for consistent formatting:

**.prettierrc:**
```json
{
  "semi": true,
  "trailingComma": "all",
  "singleQuote": true,
  "printWidth": 100,
  "tabWidth": 2,
  "arrowParens": "avoid"
}
```

**.editorconfig:**
```ini
root = true

[*]
charset = utf-8
indent_style = space
indent_size = 2
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
```

### 4.7. Languages (Vietnamese / English)

The game speaks Vietnamese (default) and English. Players switch from the login screen or from
Manage → Language; the choice is kept in `localStorage` (`civ.lang`) and the page reloads.

**Client text** goes through `t()` from `apps/web-game/src/i18n`. Write the Vietnamese sentence;
it is also the key, and `{0}`, `{1}`... are filled from the extra arguments:

```ts
import { t } from '../../i18n';
showToast(t('Đã lưu biên chế của {0}', hero.name));
```

Add the English to `src/i18n/en.ts` with the same placeholders. A missing entry shows the
Vietnamese. Format numbers and dates with `formatNumber` or `locale()`, never a fixed `'vi-VN'`.
World map place names in `public/assets/world/world.json` go through `placeName()`
(`src/i18n/places.ts`). The admin and art-review pages are internal and stay Vietnamese.

**Server text.** The client sends `X-Lang: vi|en` on every request. `TransformInterceptor`
translates every string in the response by exact match (identifiers such as `id`, `code`,
`type`, `username` and `*Id` fields are skipped), and `HttpExceptionFilter` translates the error
message. The dictionaries are in `apps/game-api/src/common/i18n/`:

| File | Holds |
|---|---|
| `vi-en.ts` | Vietnamese config data (names, descriptions) and service messages → English |
| `en-vi.ts` | Text written in English (building names, quests, older errors) → Vietnamese |

An entry with `{0}` is a pattern: `'Tiền đồn {0}': 'Outpost {0}'` also translates the filled-in
part. When you add a message, config name or description, add its translation in the same
change. Requests without `X-Lang` (admin tools, tests) get the text as written.

---

## 5. Git Workflow

### 5.1. Branch Naming

```
main                    # Production-ready code
develop                 # Integration branch
feature/feature-name    # New features
bugfix/bug-description  # Bug fixes
hotfix/critical-fix     # Production hotfixes
refactor/refactor-name  # Code refactoring
docs/documentation      # Documentation updates
```

**Examples:**
```
feature/auth-system
feature/building-construction
feature/battle-system
bugfix/resource-calculation
hotfix/security-vulnerability
refactor/database-queries
docs/api-spec-update
```

### 5.2. Commit Message Format

Follow Conventional Commits:

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `style`: Code style changes (formatting, missing semicolons, etc.)
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Adding or updating tests
- `build`: Build system or dependency changes
- `ci`: CI/CD pipeline changes
- `chore`: Other changes that don't modify src or test files

**Examples:**
```bash
# Good commit messages
git commit -m "feat(building): add construction queue system"
git commit -m "fix(resource): correct production calculation with remainder"
git commit -m "docs(api): update battle endpoint specification"
git commit -m "refactor(auth): extract JWT validation to separate service"
git commit -m "test(army): add unit tests for training queue"

# With body
git commit -m "feat(battle): implement auto battle combat engine

- Add combat simulation with round-based resolution
- Implement counter system (Infantry > Cavalry > Archer > Infantry)
- Calculate damage with random factor and defense
- Save battle report to database

Closes #42"
```

### 5.3. Git Workflow

**Feature Development:**

```bash
# 1. Start from develop
git checkout develop
git pull origin develop

# 2. Create feature branch
git checkout -b feature/building-system

# 3. Work on feature, commit regularly
git add .
git commit -m "feat(building): add building placement validation"

# 4. Keep feature branch updated
git checkout develop
git pull origin develop
git checkout feature/building-system
git merge develop

# 5. Push feature branch
git push origin feature/building-system

# 6. Create Pull Request on GitHub

# 7. After approval and merge, delete branch
git checkout develop
git pull origin develop
git branch -d feature/building-system
```

**Hotfix:**

```bash
# 1. Branch from main
git checkout main
git pull origin main
git checkout -b hotfix/critical-security-fix

# 2. Fix the issue
git commit -m "fix(auth): patch JWT vulnerability"

# 3. Merge to main AND develop
git checkout main
git merge hotfix/critical-security-fix
git push origin main

git checkout develop
git merge hotfix/critical-security-fix
git push origin develop

# 4. Delete hotfix branch
git branch -d hotfix/critical-security-fix
```

### 5.4. Pull Request Guidelines

**PR Title:**
```
feat(building): Add construction queue system
fix(resource): Correct production remainder calculation
```

**PR Description Template:**

```markdown
## Description
Brief description of what this PR does.

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Changes Made
- List of specific changes
- Another change
- Yet another change

## Testing
How was this tested?
- [ ] Unit tests added/updated
- [ ] Integration tests added/updated
- [ ] Manual testing performed

## Checklist
- [ ] Code follows project conventions
- [ ] Self-review completed
- [ ] Comments added for complex logic
- [ ] Documentation updated
- [ ] No new warnings generated
- [ ] Tests pass locally
- [ ] Dependent changes merged

## Screenshots (if applicable)
Attach screenshots or GIFs if UI changes

## Related Issues
Closes #123
Related to #456
```

### 5.5. .gitignore

```gitignore
# Dependencies
node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Build outputs
dist/
build/
.next/
out/

# Environment variables
.env
.env.local
.env.*.local

# IDE
.vscode/
.idea/
*.swp
*.swo
*~

# OS
.DS_Store
Thumbs.db

# Testing
coverage/
.nyc_output/

# Prisma
prisma/migrations/migration_lock.toml

# Logs
logs/
*.log

# Temp
tmp/
temp/
```

---

## 6. Backend Development

### 6.1. Initial Setup

```bash
# Navigate to backend directory
cd apps/game-api

# Install dependencies
npm install

# Setup environment variables
cp .env.example .env

# Edit .env with your settings
nano .env
```

**.env.example:**
```bash
# Server
NODE_ENV=development
PORT=3000
API_PREFIX=api/v1

# Database
DATABASE_URL="postgresql://postgres:password@localhost:5432/civilization_dev?schema=public"

# JWT
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
JWT_EXPIRES_IN=3600
REFRESH_TOKEN_EXPIRES_IN=2592000

# CORS
CORS_ORIGIN=http://localhost:5173

# Rate Limiting
RATE_LIMIT_TTL=60
RATE_LIMIT_MAX=100

# Game Config
GAME_CONFIG_VERSION=1
```

### 6.2. Create a New Module

```bash
# Generate module using NestJS CLI
cd apps/game-api
nest generate module modules/building
nest generate controller modules/building
nest generate service modules/building
```

**Example Module:**

```typescript
// building.module.ts
import { Module } from '@nestjs/common';
import { BuildingController } from './building.controller';
import { BuildingService } from './building.service';
import { ConstructionService } from './construction.service';
import { DatabaseModule } from '../../database/database.module';
import { ResourceModule } from '../resource/resource.module';

@Module({
  imports: [DatabaseModule, ResourceModule],
  controllers: [BuildingController],
  providers: [BuildingService, ConstructionService],
  exports: [BuildingService],
})
export class BuildingModule {}
```

**Example Controller:**

```typescript
// building.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BuildingService } from './building.service';
import { CreateBuildingDto } from './dto/create-building.dto';
import { UpgradeBuildingDto } from './dto/upgrade-building.dto';

@Controller('buildings')
@UseGuards(JwtAuthGuard)
export class BuildingController {
  constructor(private readonly buildingService: BuildingService) {}

  @Get()
  async findAll(@Req() req) {
    const playerId = req.user.playerId;
    return this.buildingService.findAllByPlayer(playerId);
  }

  @Get(':id')
  async findOne(@Req() req, @Param('id') id: string) {
    const playerId = req.user.playerId;
    return this.buildingService.findOne(id, playerId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req, @Body() dto: CreateBuildingDto) {
    const playerId = req.user.playerId;
    return this.buildingService.create(playerId, dto);
  }

  @Post(':id/upgrade')
  async upgrade(@Req() req, @Param('id') id: string) {
    const playerId = req.user.playerId;
    return this.buildingService.upgrade(id, playerId);
  }
}
```

**Example Service:**

```typescript
// building.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { CreateBuildingDto } from './dto/create-building.dto';

@Injectable()
export class BuildingService {
  constructor(
    private prisma: PrismaService,
    private resourceService: ResourceService,
  ) {}

  async findAllByPlayer(playerId: string) {
    const city = await this.prisma.city.findUnique({
      where: { playerId },
      include: { buildings: true },
    });

    if (!city) {
      throw new NotFoundException('City not found');
    }

    return { buildings: city.buildings };
  }

  async create(playerId: string, dto: CreateBuildingDto) {
    // Use transaction for consistency
    return this.prisma.$transaction(async tx => {
      // 1. Get city
      const city = await tx.city.findUnique({ where: { playerId } });
      if (!city) throw new NotFoundException('City not found');

      // 2. Check construction queue
      const activeQueue = await tx.constructionQueue.findFirst({
        where: { cityId: city.id, status: 'IN_PROGRESS' },
      });
      if (activeQueue) {
        throw new BadRequestException('Construction queue is full');
      }

      // 3. Validate placement
      // ... placement validation logic

      // 4. Check resources and deduct
      await this.resourceService.deductResources(city.id, dto.cost, tx);

      // 5. Create building and queue
      const building = await tx.building.create({
        data: {
          cityId: city.id,
          buildingCode: dto.buildingCode,
          level: 1,
          gridX: dto.gridX,
          gridY: dto.gridY,
        },
      });

      const queue = await tx.constructionQueue.create({
        data: {
          cityId: city.id,
          buildingId: building.id,
          buildingCode: dto.buildingCode,
          targetLevel: 1,
          gridX: dto.gridX,
          gridY: dto.gridY,
          status: 'IN_PROGRESS',
          startedAt: new Date(),
          completesAt: new Date(Date.now() + dto.duration * 1000),
        },
      });

      return { building, queue };
    });
  }
}
```

### 6.3. DTOs (Data Transfer Objects)

```typescript
// dto/create-building.dto.ts
import { IsString, IsInt, Min, Max } from 'class-validator';

export class CreateBuildingDto {
  @IsString()
  buildingCode: string;

  @IsInt()
  @Min(0)
  @Max(9)
  gridX: number;

  @IsInt()
  @Min(0)
  @Max(9)
  gridY: number;
}
```

### 6.4. Guards

```typescript
// guards/jwt-auth.guard.ts
import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }
}
```

### 6.5. Interceptors

```typescript
// interceptors/response.interceptor.ts
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      map(data => ({
        data,
        meta: {
          requestId: uuidv4(),
          timestamp: new Date().toISOString(),
        },
      })),
    );
  }
}
```

### 6.6. Exception Filters

```typescript
// filters/http-exception.filter.ts
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.message
        : 'Internal server error';

    response.status(status).json({
      error: {
        code: this.getErrorCode(exception),
        message,
        details: exception instanceof HttpException ? exception.getResponse() : {},
      },
      meta: {
        requestId: uuidv4(),
        timestamp: new Date().toISOString(),
      },
    });
  }

  private getErrorCode(exception: unknown): string {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === 'object' && 'code' in response) {
        return response.code as string;
      }
    }
    return 'INTERNAL_ERROR';
  }
}
```

### 6.7. Running the Backend

```bash
# Development mode with hot reload
npm run start:dev

# Production mode
npm run build
npm run start:prod

# Debug mode
npm run start:debug
```

---

## 7. Frontend Development

### 7.1. Initial Setup

```bash
# Navigate to frontend directory
cd apps/web-game

# Install dependencies
npm install

# Setup environment variables
cp .env.example .env

# Edit .env
nano .env
```

**.env.example:**
```bash
VITE_API_BASE_URL=http://localhost:3000/api/v1
VITE_GAME_TITLE=Project Civilization
VITE_GAME_VERSION=1.0.0
```

### 7.2. Phaser Configuration

```typescript
// game/config/game-config.ts
import Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene';
import { PreloadScene } from '../scenes/PreloadScene';
import { CityScene } from '../scenes/CityScene';

export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 1280,
  height: 720,
  parent: 'game-container',
  backgroundColor: '#2d4a2b',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      debug: process.env.NODE_ENV === 'development',
    },
  },
  scene: [BootScene, PreloadScene, CityScene],
};
```

### 7.3. Creating a Scene

```typescript
// game/scenes/CityScene.ts
import Phaser from 'phaser';
import { IsoMap } from '../map/IsoMap';

export class CityScene extends Phaser.Scene {
  private isoMap!: IsoMap;

  constructor() {
    super({ key: 'CityScene' });
  }

  create() {
    // Setup camera
    this.cameras.main.setBounds(0, 0, 2000, 2000);
    this.cameras.main.setZoom(1);

    // Create isometric map
    this.isoMap = new IsoMap(this, 10, 10);
    this.isoMap.create();

    // Setup input
    this.input.on('pointerdown', this.handlePointerDown, this);

    // Load city data
    this.loadCityData();
  }

  private async loadCityData() {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/city`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      this.renderCity(data.data);
    } catch (error) {
      console.error('Failed to load city:', error);
    }
  }

  private renderCity(cityData: any) {
    // Render buildings on map
    cityData.buildings.forEach(building => {
      this.isoMap.placeBuilding(building);
    });
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    const gridPos = this.isoMap.screenToGrid(pointer.x, pointer.y);
    console.log('Clicked tile:', gridPos);
  }

  update(time: number, delta: number) {
    // Update logic here
  }
}
```

### 7.4. Isometric Map System

```typescript
// game/map/IsoMap.ts
export class IsoMap {
  private scene: Phaser.Scene;
  private width: number;
  private height: number;
  private tileWidth = 64;
  private tileHeight = 32;
  private tiles: Phaser.GameObjects.Image[][] = [];

  constructor(scene: Phaser.Scene, width: number, height: number) {
    this.scene = scene;
    this.width = width;
    this.height = height;
  }

  create() {
    for (let y = 0; y < this.height; y++) {
      this.tiles[y] = [];
      for (let x = 0; x < this.width; x++) {
        const screenPos = this.gridToScreen(x, y);
        const tile = this.scene.add.image(screenPos.x, screenPos.y, 'tile-grass');
        tile.setInteractive();
        this.tiles[y][x] = tile;
      }
    }
  }

  gridToScreen(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - y) * (this.tileWidth / 2) + 640,
      y: (x + y) * (this.tileHeight / 2) + 100,
    };
  }

  screenToGrid(screenX: number, screenY: number): { x: number; y: number } {
    const adjustedX = screenX - 640;
    const adjustedY = screenY - 100;

    const x = adjustedX / this.tileWidth + adjustedY / this.tileHeight;
    const y = adjustedY / this.tileHeight - adjustedX / this.tileWidth;

    return {
      x: Math.round(x),
      y: Math.round(y),
    };
  }

  placeBuilding(building: any) {
    const screenPos = this.gridToScreen(building.gridX, building.gridY);
    const sprite = this.scene.add.image(screenPos.x, screenPos.y, building.buildingCode);
    sprite.setDepth(building.gridX + building.gridY);
  }
}
```

### 7.5. API Client

```typescript
// services/api/api-client.ts
import axios, { AxiosInstance, AxiosError } from 'axios';

class ApiClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: import.meta.env.VITE_API_BASE_URL,
      timeout: 10000,
    });

    // Request interceptor
    this.client.interceptors.request.use(
      config => {
        const token = localStorage.getItem('accessToken');
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      error => Promise.reject(error),
    );

    // Response interceptor
    this.client.interceptors.response.use(
      response => response,
      async (error: AxiosError) => {
        if (error.response?.status === 401) {
          // Try to refresh token
          const refreshed = await this.refreshToken();
          if (refreshed) {
            // Retry original request
            return this.client.request(error.config!);
          } else {
            // Redirect to login
            window.location.href = '/login';
          }
        }
        return Promise.reject(error);
      },
    );
  }

  private async refreshToken(): Promise<boolean> {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) return false;

      const response = await axios.post(
        `${import.meta.env.VITE_API_BASE_URL}/auth/refresh`,
        { refreshToken },
      );

      const { accessToken, refreshToken: newRefreshToken } = response.data.data;
      localStorage.setItem('accessToken', accessToken);
      localStorage.setItem('refreshToken', newRefreshToken);
      return true;
    } catch (error) {
      return false;
    }
  }

  get<T>(url: string, config?: any) {
    return this.client.get<T>(url, config);
  }

  post<T>(url: string, data?: any, config?: any) {
    return this.client.post<T>(url, data, config);
  }

  put<T>(url: string, data?: any, config?: any) {
    return this.client.put<T>(url, data, config);
  }

  delete<T>(url: string, config?: any) {
    return this.client.delete<T>(url, config);
  }
}

export const apiClient = new ApiClient();
```

```typescript
// services/api/building-api.ts
import { apiClient } from './api-client';

export const buildingApi = {
  async getAll() {
    const response = await apiClient.get('/buildings');
    return response.data;
  },

  async getOne(id: string) {
    const response = await apiClient.get(`/buildings/${id}`);
    return response.data;
  },

  async build(buildingCode: string, gridX: number, gridY: number) {
    const response = await apiClient.post('/buildings', {
      buildingCode,
      gridX,
      gridY,
    });
    return response.data;
  },

  async upgrade(id: string) {
    const response = await apiClient.post(`/buildings/${id}/upgrade`);
    return response.data;
  },
};
```

### 7.6. Running the Frontend

```bash
# Development mode with hot reload
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

---

## 8. Database Management

### 8.1. Prisma Setup

**Install Prisma:**
```bash
cd apps/game-api
npm install prisma --save-dev
npm install @prisma/client
```

**Initialize Prisma:**
```bash
npx prisma init
```

### 8.2. Prisma Schema

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String   @map("password_hash")
  status       String   @default("ACTIVE")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")

  player        Player?
  refreshTokens RefreshToken[]

  @@map("users")
}

model Player {
  id              String   @id @default(uuid())
  userId          String   @unique @map("user_id")
  username        String   @unique
  level           Int      @default(1)
  exp             BigInt   @default(0)
  civilizationId  String?  @map("civilization_id")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  user         User          @relation(fields: [userId], references: [id])
  civilization Civilization? @relation(fields: [civilizationId], references: [id])
  city         City?
  quests       PlayerQuest[]

  @@map("players")
}

model Civilization {
  id            String   @id @default(uuid())
  code          String   @unique
  name          String
  isActive      Boolean  @default(true) @map("is_active")
  configVersion Int      @map("config_version")
  createdAt     DateTime @default(now()) @map("created_at")

  players Player[]

  @@map("civilizations")
}

model City {
  id                    String   @id @default(uuid())
  playerId              String   @unique @map("player_id")
  name                  String
  mapWidth              Int      @default(10) @map("map_width")
  mapHeight             Int      @default(10) @map("map_height")
  lastResourceUpdateAt  DateTime @default(now()) @map("last_resource_update_at")
  createdAt             DateTime @default(now()) @map("created_at")
  updatedAt             DateTime @updatedAt @map("updated_at")

  player              Player                @relation(fields: [playerId], references: [id])
  resources           PlayerResource[]
  buildings           Building[]
  constructionQueues  ConstructionQueue[]
  armyUnits           ArmyUnit[]
  trainingQueues      TrainingQueue[]
  battles             Battle[]

  @@map("cities")
}

// Add more models according to DATABASE.md...
```

### 8.3. Migrations

```bash
# Create migration
npx prisma migrate dev --name init

# Apply migrations (production)
npx prisma migrate deploy

# Reset database (development only)
npx prisma migrate reset

# Generate Prisma Client
npx prisma generate
```

### 8.4. Seeding

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...');

  // Load game config
  const configPath = path.join(__dirname, '../../docs/GAME_CONFIG.seed.json');
  const gameConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

  // Seed civilizations
  console.log('Seeding civilizations...');
  for (const civ of gameConfig.civilizations) {
    await prisma.civilization.upsert({
      where: { code: civ.code },
      update: {},
      create: {
        code: civ.code,
        name: civ.name,
        isActive: true,
        configVersion: gameConfig.version,
      },
    });
  }

  // Seed NPCs
  console.log('Seeding NPCs...');
  for (const npc of gameConfig.npc_enemies.definitions) {
    await prisma.nPCEnemy.upsert({
      where: { code: npc.code },
      update: {},
      create: {
        code: npc.code,
        name: npc.name,
        level: npc.level,
        composition: npc.composition,
        rewards: npc.rewards,
        isActive: npc.is_active,
      },
    });
  }

  console.log('✅ Database seeded successfully');
}

main()
  .catch(e => {
    console.error('❌ Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

**Run seed:**
```bash
npx prisma db seed
```

**package.json:**
```json
{
  "prisma": {
    "seed": "ts-node prisma/seed.ts"
  }
}
```

### 8.5. Prisma Studio

```bash
# Open Prisma Studio (GUI for database)
npx prisma studio
```

---

## 9. Testing Guide

### 9.1. Unit Tests (Backend)

**Jest Configuration:**

```typescript
// jest.config.js
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  collectCoverageFrom: [
    '**/*.(t|j)s',
    '!**/*.spec.ts',
    '!**/node_modules/**',
  ],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
};
```

**Example Unit Test:**

```typescript
// building.service.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { BuildingService } from './building.service';
import { PrismaService } from '../../database/prisma.service';
import { ResourceService } from '../resource/resource.service';
import { NotFoundException } from '@nestjs/common';

describe('BuildingService', () => {
  let service: BuildingService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BuildingService,
        {
          provide: PrismaService,
          useValue: {
            building: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              create: jest.fn(),
            },
            city: {
              findUnique: jest.fn(),
            },
          },
        },
        {
          provide: ResourceService,
          useValue: {
            deductResources: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BuildingService>(BuildingService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAllByPlayer', () => {
    it('should return buildings for a player', async () => {
      const mockCity = {
        id: 'city-1',
        playerId: 'player-1',
        buildings: [{ id: 'building-1', buildingCode: 'SAWMILL', level: 2 }],
      };

      jest.spyOn(prisma.city, 'findUnique').mockResolvedValue(mockCity as any);

      const result = await service.findAllByPlayer('player-1');

      expect(result.buildings).toHaveLength(1);
      expect(result.buildings[0].buildingCode).toBe('SAWMILL');
    });

    it('should throw NotFoundException if city not found', async () => {
      jest.spyOn(prisma.city, 'findUnique').mockResolvedValue(null);

      await expect(service.findAllByPlayer('player-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
```

**Run tests:**
```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run tests with coverage
npm test -- --coverage

# Run specific test file
npm test building.service.spec.ts
```

### 9.2. Integration Tests

```typescript
// building.controller.spec.ts (Integration)
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../database/prisma.service';

describe('BuildingController (Integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let authToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // Create test user and get auth token
    const authResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'test@example.com',
        password: 'Password123!',
        username: 'TestUser',
      });

    authToken = authResponse.body.data.tokens.accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('GET /buildings', () => {
    it('should return buildings for authenticated user', () => {
      return request(app.getHttpServer())
        .get('/buildings')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200)
        .expect(res => {
          expect(res.body.data).toHaveProperty('buildings');
          expect(Array.isArray(res.body.data.buildings)).toBe(true);
        });
    });

    it('should return 401 for unauthenticated request', () => {
      return request(app.getHttpServer()).get('/buildings').expect(401);
    });
  });

  describe('POST /buildings', () => {
    it('should create a new building', () => {
      return request(app.getHttpServer())
        .post('/buildings')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          buildingCode: 'QUARRY',
          gridX: 6,
          gridY: 2,
        })
        .expect(201)
        .expect(res => {
          expect(res.body.data.building).toHaveProperty('id');
          expect(res.body.data.building.buildingCode).toBe('QUARRY');
        });
    });
  });
});
```

### 9.3. E2E Tests

```typescript
// e2e/game-flow.e2e-spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Game Flow (E2E)', () => {
  let app: INestApplication;
  let authToken: string;
  let playerId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('should complete full game flow: register -> select civilization -> build -> train -> battle', async () => {
    // 1. Register
    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'player@example.com',
        password: 'Password123!',
        username: 'Player1',
      })
      .expect(201);

    authToken = registerResponse.body.data.tokens.accessToken;
    playerId = registerResponse.body.data.player.id;

    // 2. Select civilization
    const civResponse = await request(app.getHttpServer())
      .post('/players/civilization')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ civilizationId: 'rome-uuid' })
      .expect(200);

    expect(civResponse.body.data.player.civilizationId).toBeDefined();

    // 3. Build a Quarry
    const buildResponse = await request(app.getHttpServer())
      .post('/buildings')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        buildingCode: 'QUARRY',
        gridX: 6,
        gridY: 2,
      })
      .expect(201);

    expect(buildResponse.body.data.building.buildingCode).toBe('QUARRY');

    // 4. Train Infantry
    const trainResponse = await request(app.getHttpServer())
      .post('/army/train')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        unitCode: 'INFANTRY',
        quantity: 20,
      })
      .expect(201);

    expect(trainResponse.body.data.trainingQueue.quantity).toBe(20);

    // 5. Attack NPC (after training completes - simulate time pass)
    // In real test, you'd wait or mock time
    const battleResponse = await request(app.getHttpServer())
      .post('/battles/npc')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        npcEnemyId: 'bandit-camp-uuid',
        army: {
          INFANTRY: 20,
          ARCHER: 0,
          CAVALRY: 0,
        },
      })
      .expect(201);

    expect(battleResponse.body.data.battle.result).toBeDefined();
  });
});
```

### 9.4. Frontend Tests

```typescript
// game/map/IsoMap.spec.ts
import { IsoMap } from './IsoMap';

describe('IsoMap', () => {
  let map: IsoMap;
  let mockScene: any;

  beforeEach(() => {
    mockScene = {
      add: {
        image: jest.fn().mockReturnValue({
          setInteractive: jest.fn(),
          setDepth: jest.fn(),
        }),
      },
    };

    map = new IsoMap(mockScene, 10, 10);
  });

  describe('gridToScreen', () => {
    it('should convert grid coordinates to screen coordinates', () => {
      const result = map.gridToScreen(0, 0);
      expect(result).toEqual({ x: 640, y: 100 });
    });

    it('should handle non-zero coordinates', () => {
      const result = map.gridToScreen(5, 5);
      expect(result).toEqual({ x: 640, y: 260 });
    });
  });

  describe('screenToGrid', () => {
    it('should convert screen coordinates back to grid coordinates', () => {
      const screen = map.gridToScreen(5, 3);
      const grid = map.screenToGrid(screen.x, screen.y);
      expect(grid.x).toBe(5);
      expect(grid.y).toBe(3);
    });
  });
});
```

---

## 10. Debugging Tips

### 10.1. Backend Debugging (VS Code)

**launch.json:**
```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Debug NestJS",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "start:debug"],
      "cwd": "${workspaceFolder}/apps/game-api",
      "console": "integratedTerminal",
      "restart": true,
      "protocol": "inspector",
      "sourceMaps": true,
      "resolveSourceMapLocations": [
        "${workspaceFolder}/**",
        "!**/node_modules/**"
      ]
    }
  ]
}
```

### 10.2. Frontend Debugging

**Browser DevTools:**
- F12 to open DevTools
- Sources tab for breakpoints
- Console for logs
- Network tab for API calls

**Phaser Debugging:**
```typescript
// Enable debug in game config
export const gameConfig: Phaser.Types.Core.GameConfig = {
  // ...
  physics: {
    default: 'arcade',
    arcade: {
      debug: true, // Shows physics bodies
    },
  },
};

// Debug logs in scene
console.log('Scene created:', this.scene.key);
console.log('Camera bounds:', this.cameras.main.getBounds());
```

### 10.3. Database Debugging

```bash
# View database logs
tail -f /var/log/postgresql/postgresql-14-main.log

# Check connections
psql -U postgres -c "SELECT * FROM pg_stat_activity;"

# Explain query
psql -U postgres -d civilization_dev -c "EXPLAIN ANALYZE SELECT * FROM buildings WHERE city_id = 'uuid';"
```

**Prisma Debug:**
```bash
# Enable Prisma query logging
DATABASE_URL="postgresql://..." DEBUG="prisma:query" npm run start:dev
```

### 10.4. Common Debugging Commands

```bash
# Check if ports are in use
lsof -i :3000  # Backend
lsof -i :5173  # Frontend

# Kill process on port
kill -9 $(lsof -t -i:3000)

# Check environment variables
printenv | grep DATABASE

# Test database connection
psql $DATABASE_URL -c "SELECT 1"

# View API logs
tail -f apps/game-api/logs/app.log

# View Docker logs
docker-compose logs -f api
```

---

## 11. Common Issues & Solutions

### 11.1. Database Connection Issues

**Problem:** `Error: Can't reach database server`

**Solutions:**
```bash
# 1. Check if PostgreSQL is running
sudo systemctl status postgresql

# 2. Start PostgreSQL
sudo systemctl start postgresql

# 3. Verify connection string
echo $DATABASE_URL

# 4. Test connection manually
psql "postgresql://postgres:password@localhost:5432/civilization_dev"

# 5. Check firewall
sudo ufw allow 5432
```

### 11.2. Prisma Migration Errors

**Problem:** `Migration failed to apply`

**Solutions:**
```bash
# 1. Reset database (development only!)
npx prisma migrate reset

# 2. Force apply migrations
npx prisma migrate deploy --force

# 3. Clear migration lock
psql -U postgres -d civilization_dev -c "DELETE FROM _prisma_migrations WHERE migration_name = 'migration_lock';"

# 4. Generate Prisma Client
npx prisma generate
```

### 11.3. Port Already in Use

**Problem:** `Error: listen EADDRINUSE: address already in use :::3000`

**Solutions:**
```bash
# Find and kill process
lsof -ti:3000 | xargs kill -9

# Or use different port
PORT=3001 npm run start:dev
```

### 11.4. CORS Errors

**Problem:** `Access to fetch at ... from origin ... has been blocked by CORS policy`

**Solution:**
```typescript
// main.ts
app.enableCors({
  origin: ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
});
```

### 11.5. JWT Token Expired

**Problem:** `401 Unauthorized` on every request

**Solutions:**
```typescript
// 1. Clear local storage
localStorage.clear();

// 2. Implement token refresh logic (see API Client section)

// 3. Check token expiration time
const payload = JSON.parse(atob(token.split('.')[1]));
console.log('Expires:', new Date(payload.exp * 1000));
```

### 11.6. Phaser Assets Not Loading

**Problem:** `Failed to load resource: the server responded with a status of 404`

**Solutions:**
```typescript
// 1. Check asset path
this.load.image('tile', '/assets/images/tile.png'); // ✅
this.load.image('tile', 'assets/images/tile.png'); // ❌ missing leading /

// 2. Verify asset exists
ls public/assets/images/tile.png

// 3. Clear browser cache
// Hard reload: Ctrl+Shift+R (Windows/Linux) or Cmd+Shift+R (Mac)
```

### 11.7. TypeScript Compilation Errors

**Problem:** `Cannot find module or its corresponding type declarations`

**Solutions:**
```bash
# 1. Install types
npm install --save-dev @types/node @types/jest

# 2. Clear and rebuild
rm -rf dist node_modules package-lock.json
npm install
npm run build

# 3. Update tsconfig.json paths
{
  "compilerOptions": {
    "baseUrl": "./",
    "paths": {
      "@/*": ["src/*"]
    }
  }
}
```

### 11.8. Memory Leaks

**Problem:** Server crashes with `JavaScript heap out of memory`

**Solutions:**
```bash
# 1. Increase Node memory limit
NODE_OPTIONS="--max-old-space-size=4096" npm run start

# 2. Check for memory leaks
node --inspect npm run start
# Open chrome://inspect in Chrome
# Take heap snapshots

# 3. Fix common leaks
# - Clear event listeners
# - Close database connections
# - Unsubscribe from observables
```

---

## 12. Deployment

### 12.1. Environment Configuration

**Production .env:**
```bash
# NEVER commit this file!
NODE_ENV=production
PORT=3000
API_PREFIX=api/v1

DATABASE_URL="postgresql://user:password@db-host:5432/civilization_prod?schema=public"

JWT_SECRET=your-very-long-and-secure-secret-key-change-this
JWT_EXPIRES_IN=3600
REFRESH_TOKEN_EXPIRES_IN=2592000

CORS_ORIGIN=https://yourdomain.com

RATE_LIMIT_TTL=60
RATE_LIMIT_MAX=100
```

### 12.2. Docker Deployment

**Dockerfile.api:**
```dockerfile
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci

COPY . .

RUN npm run build
RUN npx prisma generate

FROM node:18-alpine

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package*.json ./

EXPOSE 3000

CMD ["npm", "run", "start:prod"]
```

**Dockerfile.web:**
```dockerfile
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

**docker-compose.prod.yml:**
```yaml
version: '3.8'

services:
  postgres:
    image: postgres:14-alpine
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - app-network
    restart: unless-stopped

  api:
    build:
      context: ./apps/game-api
      dockerfile: ../../docker/Dockerfile.api
    environment:
      DATABASE_URL: postgresql://${DB_USER}:${DB_PASSWORD}@postgres:5432/${DB_NAME}
      JWT_SECRET: ${JWT_SECRET}
      NODE_ENV: production
    depends_on:
      - postgres
    networks:
      - app-network
    restart: unless-stopped

  web:
    build:
      context: ./apps/web-game
      dockerfile: ../../docker/Dockerfile.web
    ports:
      - "80:80"
      - "443:443"
    depends_on:
      - api
    networks:
      - app-network
    restart: unless-stopped

volumes:
  postgres_data:

networks:
  app-network:
    driver: bridge
```

### 12.3. Deployment Commands

```bash
# Build images
docker-compose -f docker-compose.prod.yml build

# Start services
docker-compose -f docker-compose.prod.yml up -d

# View logs
docker-compose -f docker-compose.prod.yml logs -f

# Run migrations
docker-compose -f docker-compose.prod.yml exec api npx prisma migrate deploy

# Stop services
docker-compose -f docker-compose.prod.yml down
```

### 12.4. CI/CD with GitHub Actions

**.github/workflows/deploy.yml:**
```yaml
name: Deploy to Production

on:
  push:
    branches:
      - main

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run tests
        run: npm test
      
      - name: Run linter
        run: npm run lint

  deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Login to Docker Hub
        uses: docker/login-action@v2
        with:
          username: ${{ secrets.DOCKER_USERNAME }}
          password: ${{ secrets.DOCKER_PASSWORD }}
      
      - name: Build and push
        run: |
          docker-compose -f docker-compose.prod.yml build
          docker-compose -f docker-compose.prod.yml push
      
      - name: Deploy to server
        uses: appleboy/ssh-action@master
        with:
          host: ${{ secrets.SERVER_HOST }}
          username: ${{ secrets.SERVER_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          script: |
            cd /var/www/project-civilization
            docker-compose -f docker-compose.prod.yml pull
            docker-compose -f docker-compose.prod.yml up -d
            docker-compose -f docker-compose.prod.yml exec -T api npx prisma migrate deploy
```

### 12.5. Database Backup

```bash
# Backup script
#!/bin/bash
BACKUP_DIR="/backups/civilization"
DATE=$(date +%Y%m%d_%H%M%S)
FILENAME="civilization_backup_${DATE}.sql"

mkdir -p $BACKUP_DIR

pg_dump -U postgres -h localhost civilization_prod > "${BACKUP_DIR}/${FILENAME}"

gzip "${BACKUP_DIR}/${FILENAME}"

# Keep only last 30 days
find $BACKUP_DIR -name "*.gz" -mtime +30 -delete

echo "Backup completed: ${FILENAME}.gz"
```

**Restore:**
```bash
gunzip civilization_backup_20261031.sql.gz
psql -U postgres -h localhost civilization_prod < civilization_backup_20261031.sql
```

### 12.6. Monitoring

**Health Check Endpoint:**
```typescript
// health.controller.ts
import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async check() {
    const dbHealthy = await this.checkDatabase();
    
    return {
      status: dbHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        database: dbHealthy ? 'ok' : 'error',
      },
    };
  }

  private async checkDatabase(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      return false;
    }
  }
}
```

---

## Appendix A: Useful Scripts

### package.json Scripts

```json
{
  "scripts": {
    "dev": "concurrently \"npm run dev:api\" \"npm run dev:web\"",
    "dev:api": "cd apps/game-api && npm run start:dev",
    "dev:web": "cd apps/web-game && npm run dev",
    
    "build": "npm run build:api && npm run build:web",
    "build:api": "cd apps/game-api && npm run build",
    "build:web": "cd apps/web-game && npm run build",
    
    "test": "npm run test:api && npm run test:web",
    "test:api": "cd apps/game-api && npm test",
    "test:web": "cd apps/web-game && npm test",
    
    "db:setup": "cd apps/game-api && npx prisma migrate dev && npx prisma db seed",
    "db:migrate": "cd apps/game-api && npx prisma migrate dev",
    "db:seed": "cd apps/game-api && npx prisma db seed",
    "db:studio": "cd apps/game-api && npx prisma studio",
    "db:reset": "cd apps/game-api && npx prisma migrate reset",
    
    "lint": "npm run lint:api && npm run lint:web",
    "lint:api": "cd apps/game-api && npm run lint",
    "lint:web": "cd apps/web-game && npm run lint",
    
    "format": "prettier --write \"**/*.{ts,tsx,js,json,md}\"",
    
    "docker:build": "docker-compose build",
    "docker:up": "docker-compose up -d",
    "docker:down": "docker-compose down",
    "docker:logs": "docker-compose logs -f"
  }
}
```

---

## Appendix B: Resources

### Documentation
- NestJS: https://docs.nestjs.com/
- Prisma: https://www.prisma.io/docs/
- Phaser 3: https://photonstorm.github.io/phaser3-docs/
- PostgreSQL: https://www.postgresql.org/docs/

### Tools
- Postman: https://www.postman.com/
- pgAdmin: https://www.pgadmin.org/
- Docker: https://docs.docker.com/

### Community
- NestJS Discord: https://discord.gg/nestjs
- Phaser Discord: https://discord.gg/phaser

---

**End of Development Guide v1.0**

For questions or issues, please refer to the project documentation or create an issue on GitHub.
