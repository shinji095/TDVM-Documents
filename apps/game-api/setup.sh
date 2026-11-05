#!/bin/bash
# Complete setup script for Civilization Game API

echo "🎮 Civilization Game - Complete Setup Script"
echo "==========================================="
echo ""

cd "$(dirname "$0")"

# Step 1: Fix TypeScript build
echo "Step 1/5: Fixing TypeScript configuration..."
./fix-build.sh
if [ $? -ne 0 ]; then
  echo "❌ Build fix failed. Please check errors above."
  exit 1
fi

echo ""
echo "Step 2/5: Checking PostgreSQL..."

# Check if PostgreSQL is running
if command -v psql &> /dev/null; then
  echo "✅ PostgreSQL CLI found"
  
  # Try to connect
  if psql -U postgres -c "SELECT 1" &> /dev/null || psql -c "SELECT 1" &> /dev/null; then
    echo "✅ PostgreSQL is running"
  else
    echo "⚠️  PostgreSQL CLI found but server not running"
    echo ""
    echo "To start PostgreSQL:"
    echo "  macOS: brew services start postgresql@14"
    echo "  Linux: sudo systemctl start postgresql"
    echo "  Docker: See SETUP.md"
  fi
else
  echo "⚠️  PostgreSQL not found"
  echo ""
  echo "To install PostgreSQL:"
  echo "  macOS: brew install postgresql@14"
  echo "  Docker: docker run --name civilization-postgres -e POSTGRES_PASSWORD=password -e POSTGRES_DB=civilization_dev -p 5432:5432 -d postgres:14"
  echo ""
  echo "Or update DATABASE_URL in .env to point to your PostgreSQL instance"
fi

echo ""
echo "Step 3/5: Checking database connection..."

if npx prisma db execute --stdin <<< "SELECT 1" &> /dev/null; then
  echo "✅ Database connection successful"
  
  echo ""
  echo "Step 4/5: Running migrations..."
  npx prisma migrate dev --name init
  
  echo ""
  echo "Step 5/5: Seeding database..."
  npx prisma db seed
  
  echo ""
  echo "✅ Setup complete!"
  echo ""
  echo "🚀 Start the server with:"
  echo "   npm run start:dev"
  echo ""
  echo "📖 API documentation: http://localhost:3000/api/v1"
  echo "🏥 Health check: http://localhost:3000/api/v1/health"
  
else
  echo "⚠️  Cannot connect to database"
  echo ""
  echo "Please:"
  echo "1. Ensure PostgreSQL is running"
  echo "2. Create database: createdb civilization_dev"
  echo "3. Check DATABASE_URL in .env file"
  echo "4. Run this script again"
  echo ""
  echo "Manual setup:"
  echo "  npx prisma migrate dev"
  echo "  npx prisma db seed"
  echo "  npm run start:dev"
fi
