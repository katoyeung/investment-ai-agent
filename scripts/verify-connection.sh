#!/bin/bash
# Test database connectivity from container

echo "🔍 Testing Database Connection"
echo "=============================="
echo ""

echo "Configuration:"
cat .env | grep -E "DATABASE_URL|REDIS_URL"
echo ""

echo "Testing connectivity to 127.0.1.1 (OrbStack host):"
echo ""

# Test PostgreSQL
if timeout 3 bash -c "cat < /dev/tcp/127.0.1.1/5432" 2>/dev/null; then
    echo "✅ PostgreSQL (127.0.1.1:5432): ACCESSIBLE"
else
    echo "❌ PostgreSQL (127.0.1.1:5432): NOT ACCESSIBLE"
    echo ""
    echo "   To fix:"
    echo "   1. On your HOST machine, run: docker compose up -d postgres redis"
    echo "   2. Wait 5 seconds for databases to start"
    echo "   3. Run this script again to verify"
fi

echo ""

# Test Redis
if timeout 3 bash -c "cat < /dev/tcp/127.0.1.1/6379" 2>/dev/null; then
    echo "✅ Redis (127.0.1.1:6379): ACCESSIBLE"
else
    echo "❌ Redis (127.0.1.1:6379): NOT ACCESSIBLE"
    echo ""
    echo "   To fix:"
    echo "   1. On your HOST machine, run: docker compose up -d postgres redis"
    echo "   2. Wait 5 seconds for databases to start"
    echo "   3. Run this script again to verify"
fi

echo ""
echo "=============================="
