# Project Civilization - Game API

Backend server cho game chiến thuật xây dựng thành phố Project Civilization.

## 🎮 Tech Stack

- **Framework:** NestJS 12
- **Language:** TypeScript
- **Database:** PostgreSQL 14+
- **ORM:** Prisma 5
- **Authentication:** JWT + Refresh Tokens
- **Password Hashing:** Argon2
- **Validation:** class-validator

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ 
- PostgreSQL 14+
- npm 9+

### Installation

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Edit .env with your database credentials
nano .env
```

### Database Setup

**Option 1: Using Docker (Recommended)**
```bash
docker run --name civilization-postgres \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=civilization_dev \
  -p 5432:5432 \
  -d postgres:14
```

**Option 2: Local PostgreSQL**
```bash
# Create database
createdb civilization_dev
```

### Run Migrations & Seed

```bash
# Generate Prisma Client
npx prisma generate

# Run migrations
npx prisma migrate dev --name init

# Seed database (civilizations, NPCs, game config)
npx prisma db seed
```

### Start Development Server

```bash
npm run start:dev
```

Server will start at: `http://localhost:3000`

API base URL: `http://localhost:3000/api/v1`

## 📡 API Endpoints

### Authentication
- `POST /auth/register` - Register new user
- `POST /auth/login` - Login
- `POST /auth/refresh` - Refresh access token
- `POST /auth/logout` - Logout

### Player
- `GET /players/me` - Get player profile
- `POST /players/civilization` - Select civilization

### Civilization
- `GET /civilizations` - List all civilizations
- `GET /civilizations/:id` - Get civilization details

### City
- `GET /city` - Get city overview
- `GET /city/map` - Get city map with buildings

### Resources
- `GET /resources` - Get resources with production rates

### Health
- `GET /health` - Health check

## 🧪 Testing

```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

## 📚 API Documentation

For detailed API documentation, see [API_SPEC.md](../../docs/API_SPEC.md)

## 🗄️ Database Schema

See [DATABASE.md](../../docs/DATABASE.md) for complete schema documentation.

## 🎯 Game Design

See [GDD.md](../../docs/GDD.md) for game design document.

## 🏗️ Project Structure

```
src/
├── common/           # Shared utilities
│   ├── decorators/
│   ├── exceptions/
│   ├── filters/
│   ├── guards/
│   ├── interceptors/
│   └── pipes/
├── config/           # Configuration
├── database/         # Prisma setup
├── modules/          # Feature modules
│   ├── auth/
│   ├── player/
│   ├── civilization/
│   ├── city/
│   └── resource/
├── health/           # Health check
├── app.module.ts
└── main.ts
```

## 🔒 Environment Variables

Required variables in `.env`:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/civilization_dev
JWT_SECRET=your-secret-key-min-32-chars
JWT_EXPIRES_IN=3600
REFRESH_TOKEN_SECRET=your-refresh-secret-key
REFRESH_TOKEN_EXPIRES_IN=2592000
CORS_ORIGIN=http://localhost:5173
```

## 📝 Development Commands

```bash
# Start development server with watch mode
npm run start:dev

# Build for production
npm run build

# Start production server
npm run start:prod

# Lint code
npm run lint

# Format code
npm run format

# Open Prisma Studio (Database GUI)
npx prisma studio
```

## 🐛 Debugging

VS Code debug configuration is available. Press F5 to start debugging.

## 📊 Progress

**Current Status:** Phase 2 Complete (62%)

**Completed Modules:**
- ✅ Auth (Register, Login, JWT)
- ✅ Player (Profile, Civilization Selection)
- ✅ Civilization (List, Details)
- ✅ City (Overview, Map)
- ✅ Resource (Production, Storage)

**Pending Modules:**
- ⏳ Building (Construction, Upgrades)
- ⏳ Army (Training)
- ⏳ Battle (Combat Engine)
- ⏳ Quest (Progression)
- ⏳ World (NPCs)

See [BACKEND_PROGRESS.md](../../docs/BACKEND_PROGRESS.md) for detailed progress.

## 🤝 Contributing

1. Create feature branch
2. Implement feature with tests
3. Run linter and tests
4. Submit pull request

## 📄 License

UNLICENSED - Private Project

## 👥 Team

Developed with AI assistance for Project Civilization MVP.
