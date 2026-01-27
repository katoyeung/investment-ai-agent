#!/bin/bash
# ⚠️  RUN THIS ON YOUR HOST MACHINE (not in the container)
# This script starts PostgreSQL and Redis on your host using Docker

echo "🗄️  Starting Investment AI Database Services on Host..."
echo ""

# Check if Docker is running
if ! docker ps > /dev/null 2>&1; then
    echo "❌ Docker is not running!"
    echo "   Please start Docker Desktop first"
    exit 1
fi

# Check if project directory exists
if [ ! -f "docker-compose.yml" ]; then
    echo "❌ docker-compose.yml not found!"
    echo "   Please run this from the investment-ai-agent directory"
    exit 1
fi

echo "✓ Docker is running"
echo ""

# Start only databases (not the application services)
echo "✓ Starting PostgreSQL and Redis..."
docker compose up -d postgres redis

echo ""
echo "✓ Waiting for databases to be ready..."
sleep 5

# Check if databases are running
echo ""
echo "=== Database Status ==="

if docker ps | grep -q "investment-ai-postgres"; then
    echo "✅ PostgreSQL is RUNNING"
    echo "   Port: 5432"
    echo "   Host: host.docker.internal (from container)"
    echo "   Host: localhost (from host machine)"
    echo "   Database: investment_ai"
    echo "   User: investment_user"
    echo "   Password: investment_password"
else
    echo "❌ PostgreSQL failed to start"
    docker compose logs postgres
    exit 1
fi

echo ""

if docker ps | grep -q "investment-ai-redis"; then
    echo "✅ Redis is RUNNING"
    echo "   Port: 6379"
    echo "   Host: host.docker.internal (from container)"
    echo "   Host: localhost (from host machine)"
else
    echo "❌ Redis failed to start"
    docker compose logs redis
    exit 1
fi

echo ""
echo "✅ Databases are ready!"
echo ""
echo "📝 Next steps:"
echo "   1. The containerized services will auto-connect"
echo "   2. Restart services in the container if needed"
echo ""
echo "🧪 Test database connection from host:"
echo "   docker exec -it investment-ai-postgres psql -U investment_user -d investment_ai"
echo ""
