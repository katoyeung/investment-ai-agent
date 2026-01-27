#!/bin/bash
# Start Investment AI Agent services locally (requires databases running)

set -e

echo "🚀 Starting Investment AI Agent services locally..."

# Check if bun is installed
if ! command -v bun &> /dev/null; then
    echo "❌ bun is not installed. Install it from https://bun.sh"
    exit 1
fi

# Check if databases are accessible
if ! nc -z localhost 5432 2>/dev/null; then
    echo "⚠️  PostgreSQL is not running on localhost:5432"
    echo "   Start it with: docker compose up -d postgres redis"
    echo "   Or install PostgreSQL locally"
    exit 1
fi

if ! nc -z localhost 6379 2>/dev/null; then
    echo "⚠️  Redis is not running on localhost:6379"
    echo "   Start it with: docker compose up -d redis"
    echo "   Or install Redis locally"
    exit 1
fi

echo "✅ Databases are accessible"

# Generate Prisma client
echo "📦 Generating Prisma client..."
cd packages/database
bun run generate
cd ../..

# Run migrations
echo "🗄️  Running database migrations..."
cd packages/database
bun run migrate

# Ask about seeding
read -p "Seed database with sample data? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    bun run seed
fi
cd ../..

# Start services
echo "🎯 Starting all services..."
echo "   - Portfolio: http://localhost:3007"
echo "   - Market Data: http://localhost:3002"
echo "   - Analysis: http://localhost:3003"
echo "   - Backtesting: http://localhost:3005"
echo "   - Risk Engine: http://localhost:3004"
echo "   - Notification: http://localhost:3006"
echo "   - Data Ingestion: http://localhost:3001"
echo "   - Dashboard: http://localhost:3000"
echo ""

bun run dev
