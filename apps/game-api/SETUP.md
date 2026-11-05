# Setup Instructions

## Prerequisites

- Node.js 18+ 
- PostgreSQL 14+
- npm or yarn

## Database Setup

### Option 1: Local PostgreSQL

1. Install PostgreSQL:
```bash
# macOS
brew install postgresql@14
brew services start postgresql@14

# Ubuntu/Debian
sudo apt-get install postgresql-14
sudo systemctl start postgresql
```

2. Create database:
```bash
psql -U postgres
CREATE DATABASE civilization_dev;
\q
```

### Option 2: Docker

```bash
docker run --name civilization-postgres \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=civilization_dev \
  -p 5432:5432 \
  -d postgres:14
```

## Application Setup

1. Install dependencies:
```bash
cd apps/game-api
npm install
```

2. Setup environment variables:
```bash
# Copy .env.example to .env if needed
# Update DATABASE_URL in .env to match your PostgreSQL connection
```

3. Generate Prisma Client:
```bash
npx prisma generate
```

4. Run database migrations:
```bash
npx prisma migrate dev
```

5. Seed the database:
```bash
npx prisma db seed
```

## Running the Application

### Development
```bash
npm run start:dev
```

### Production
```bash
npm run build
npm run start:prod
```

## Testing

The API will be available at: `http://localhost:3000/api/v1`

### Test Endpoints

1. **Health Check**
```bash
curl http://localhost:3000/api/v1/health
```

2. **Register**
```bash
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","username":"testuser","password":"Password123!"}'
```

3. **Login**
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Password123!"}'
```

## Implemented Modules

### ✅ Completed (100%)
- [x] Auth Module - JWT authentication with refresh tokens
- [x] Player Module - Profile management and progression
- [x] Civilization Module - 4 civilizations with unique bonuses
- [x] City Module - City management and map system
- [x] Resource Module - Production and storage system
- [x] Building Module - Construction and upgrade system
- [x] Army Module - Unit training system
- [x] Battle Module - Combat simulation with NPCs
- [x] Quest Module - Quest progression and rewards
- [x] World Module - NPC enemy management

### API Endpoints

#### Authentication
- `POST /api/v1/auth/register` - Register new account
- `POST /api/v1/auth/login` - Login
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - Logout

#### Player
- `GET /api/v1/players/me` - Get player profile
- `POST /api/v1/players/civilization` - Select civilization

#### Civilizations
- `GET /api/v1/civilizations` - List all civilizations
- `GET /api/v1/civilizations/:id` - Get civilization details

#### City
- `GET /api/v1/city` - Get city overview
- `GET /api/v1/city/map` - Get city map (10x10 grid)

#### Resources
- `GET /api/v1/resources` - Get all resources with production rates

#### Buildings
- `GET /api/v1/buildings` - List all buildings
- `GET /api/v1/buildings/:id` - Get building details
- `POST /api/v1/buildings` - Build new building
- `POST /api/v1/buildings/:id/upgrade` - Upgrade building
- `GET /api/v1/buildings/construction-queue` - Get construction queue

#### Army
- `GET /api/v1/army` - Get army units
- `POST /api/v1/army/train` - Train units
- `GET /api/v1/army/training-queue` - Get training queue

#### Battles
- `GET /api/v1/battles` - Get battle history
- `GET /api/v1/battles/:id` - Get battle details
- `POST /api/v1/battles/initiate` - Start battle with NPC

#### World (NPCs)
- `GET /api/v1/world/npcs` - List NPC enemies (with level filters)
- `GET /api/v1/world/npcs/:id` - Get NPC details

#### Quests
- `GET /api/v1/quests` - Get active quests
- `POST /api/v1/quests/claim` - Claim quest reward

## Game Features

### Battle System
- **Counter System**: Infantry > Cavalry > Archer > Infantry
- **Combat**: Auto-battle simulation with rounds
- **Casualties**: Units lost in battle
- **Rewards**: Resources and EXP for victories

### Quest System
- **Auto-activation**: Quests activate when prerequisites met
- **Progress tracking**: Automatic progress updates
- **Objectives**: Build, upgrade, train, collect, battle
- **Rewards**: Resources and EXP

### Resource System
- **Production**: Time-based with offline cap (24h)
- **Storage**: Base capacity + warehouse bonuses
- **Types**: WOOD, STONE, FOOD, GOLD

### Civilization Bonuses
- **Trung Thổ**: -5% construction time
- **Ba Tư**: +10% gold production
- **Roman**: +5% infantry attack
- **Ai Cập**: +10% food production

## Troubleshooting

### Database Connection Error
```bash
# Check PostgreSQL is running
pg_isready

# Reset database
npx prisma migrate reset
npx prisma db seed
```

### TypeScript Errors
```bash
# Regenerate Prisma Client
npx prisma generate

# Clean build
rm -rf dist node_modules/.cache
npm run build
```

### Port Already in Use
```bash
# Change PORT in .env file
PORT=3001
```

## Development Notes

- All endpoints (except auth) require JWT authentication
- Use Bearer token in Authorization header
- Server is authoritative for all game logic
- Transactions ensure data consistency
- Resources update automatically based on elapsed time
