#!/bin/bash
# Test database connection from container

echo "🔍 Testing Database Connection from Container..."
echo ""

# Load environment variables
export $(cat /workspace/investment-ai-agent/.env | grep -v '^#' | xargs)

echo "Configuration:"
echo "  DATABASE_HOST: $DATABASE_HOST"
echo "  DATABASE_PORT: $DATABASE_PORT"
echo "  DATABASE_URL: ${DATABASE_URL%%:*}... (hidden)"
echo ""

# Test PostgreSQL connection
echo "Testing PostgreSQL connection..."
if command -v psql > /dev/null 2>&1; then
    psql "$DATABASE_URL" -c "SELECT 1 as test;" > /dev/null 2>&1
    if [ $? -eq 0 ]; then
        echo "✅ PostgreSQL connection: SUCCESS"
    else
        echo "❌ PostgreSQL connection: FAILED"
        echo "   Error: $(psql "$DATABASE_URL" -c "SELECT 1;" 2>&1 | head -1)"
    fi
else
    echo "⚠️  psql client not installed, trying with nc..."
    nc -zv "$DATABASE_HOST" "$DATABASE_PORT" 2>&1
fi

echo ""

# Test Redis connection
echo "Testing Redis connection..."
if command -v redis-cli > /dev/null 2>&1; then
    redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" ping > /dev/null 2>&1
    if [ $? -eq 0 ]; then
        echo "✅ Redis connection: SUCCESS"
    else
        echo "❌ Redis connection: FAILED"
    fi
else
    echo "⚠️  redis-cli not installed, trying with nc..."
    nc -zv "$REDIS_HOST" "$REDIS_PORT" 2>&1
fi

echo ""
echo "=== Diagnostics ==="
echo ""

# Check if host.docker.internal resolves
echo "Checking DNS resolution for host.docker.internal..."
if getent hosts host.docker.internal > /dev/null 2>&1; then
    echo "✅ host.docker.internal resolves to:"
    getent hosts host.docker.internal
else
    echo "❌ host.docker.internal does NOT resolve"
    echo "   This container may not support host.docker.internal"
    echo "   Try using: --add-host=host.docker.internal:host-gateway"
fi

echo ""
echo "Docker containers on host:"
echo "  Run this on your host: docker ps | grep -E 'postgres|redis'"
