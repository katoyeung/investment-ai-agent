#!/bin/bash
# Setup databases on host for container access

echo "🗄️  Setting up databases for container access..."
echo ""

# Check if Docker is running
if ! docker ps > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker Desktop first."
    exit 1
fi

# Start databases
echo "✓ Starting PostgreSQL and Redis containers..."
docker compose up -d postgres redis

# Wait for databases to be ready
echo "✓ Waiting for databases to initialize..."
sleep 5

# Check if databases are running
if docker ps | grep -q "investment-ai-postgres"; then
    echo "✅ PostgreSQL is running"
else
    echo "❌ PostgreSQL failed to start"
    docker compose logs postgres
    exit 1
fi

if docker ps | grep -q "investment-ai-redis"; then
    echo "✅ Redis is running"
else
    echo "❌ Redis failed to start"
    docker compose logs redis
    exit 1
fi

echo ""
echo "✅ Databases are ready!"
echo ""
echo "Now you can:"
echo "1. Run services in the container with host.docker.internal"
echo "2. Or run services locally on your host"
echo ""
echo "Test connection from container:"
echo "  docker exec investment-ai-postgres psql -U investment_user -d investment_ai -c 'SELECT 1;'"
