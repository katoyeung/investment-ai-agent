#!/bin/bash
# Quick Start Guide - Run on YOUR HOST MACHINE

echo "🚀 Investment AI Agent - Local Setup"
echo "======================================"
echo ""

# 1. Check prerequisites
echo "✓ Step 1: Checking prerequisites..."
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is required for databases"
    echo "   Install from: https://docs.docker.com/desktop/"
    exit 1
fi

if ! command -v bun &> /dev/null; then
    echo "❌ bun is required"
    echo "   Install with: curl -fsSL https://bun.sh/install | bash"
    exit 1
fi

echo "✅ Prerequisites met"
echo ""

# 2. Navigate to project
echo "✓ Step 2: Navigate to project"
cd "$(dirname "$0")"
echo "   Current directory: $(pwd)"
echo ""

# 3. Update .env for localhost
echo "✓ Step 3: Configure environment"
if grep -q "127.0.1.1" .env; then
    echo "   Updating .env to use localhost..."
    sed -i.bak 's/127.0.1.1/localhost/g' .env
    echo "   ✅ Updated DATABASE_URL and REDIS_URL to localhost"
fi

# 4. Start databases
echo "✓ Step 4: Starting databases (PostgreSQL + Redis)..."
docker compose up -d postgres redis
echo "   Waiting for databases to be ready..."
sleep 5
echo ""

# 5. Install dependencies
echo "✓ Step 5: Installing dependencies..."
bun install
echo ""

# 6. Generate Prisma client
echo "✓ Step 6: Setting up database..."
cd packages/database
bun run generate
bun run migrate

read -p "   Seed database with sample data? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    bun run seed
fi
cd ../..
echo ""

# 7. Start services
echo "✓ Step 7: Starting all services..."
echo ""
echo "   🌐 Services will be available at:"
echo "   ┌─────────────────────────────────────────┐"
echo "   │ Dashboard:    http://localhost:3000     │"
echo "   │ Portfolio:    http://localhost:3007     │"
echo "   │ Market Data:  http://localhost:3002     │"
echo "   │ Analysis:     http://localhost:3003     │"
echo "   │ Backtesting:  http://localhost:3005     │"
echo "   │ Risk Engine:  http://localhost:3004     │"
echo "   │ Notification:  http://localhost:3006     │"
echo "   │ Data Ingest:  http://localhost:3001     │"
echo "   └─────────────────────────────────────────┘"
echo ""
echo "   Press Ctrl+C to stop all services"
echo ""

bun run dev
