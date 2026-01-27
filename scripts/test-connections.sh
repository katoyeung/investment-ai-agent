#!/bin/bash

# Connection test script for Docker container development
# This script tests if the container can reach the host's PostgreSQL and Redis services

echo "🔍 Testing Database and Redis connections from Docker container..."
echo ""

# Test PostgreSQL connection
echo "📊 Testing PostgreSQL connection..."
if PGPASSWORD=investment_password psql -h host.docker.internal -p 5432 -U investment_user -d investment_ai -c "SELECT version();" > /dev/null 2>&1; then
    echo "✅ PostgreSQL connection successful!"
    PGPASSWORD=investment_password psql -h host.docker.internal -p 5432 -U investment_user -d investment_ai -c "SELECT version();" | head -3
else
    echo "❌ PostgreSQL connection failed!"
    echo "   Trying alternative host: 172.17.0.1..."
    if PGPASSWORD=investment_password psql -h 172.17.0.1 -p 5432 -U investment_user -d investment_ai -c "SELECT version();" > /dev/null 2>&1; then
        echo "✅ PostgreSQL connection successful via 172.17.0.1!"
        echo "   Please update your .env file to use 172.17.0.1 instead of host.docker.internal"
    else
        echo "❌ Could not connect to PostgreSQL"
        echo ""
        echo "Troubleshooting:"
        echo "1. Ensure PostgreSQL is running on the host"
        echo "2. Check if it's listening on 0.0.0.0 (not just 127.0.0.1)"
        echo "3. Verify firewall settings"
        echo "4. Try using the host's actual IP address instead of host.docker.internal"
    fi
fi

echo ""

# Test Redis connection
echo "🔴 Testing Redis connection..."
if redis-cli -h host.docker.internal -p 6379 ping > /dev/null 2>&1; then
    echo "✅ Redis connection successful!"
    redis-cli -h host.docker.internal -p 6379 ping
else
    echo "❌ Redis connection failed!"
    echo "   Trying alternative host: 172.17.0.1..."
    if redis-cli -h 172.17.0.1 -p 6379 ping > /dev/null 2>&1; then
        echo "✅ Redis connection successful via 172.17.0.1!"
        echo "   Please update your .env file to use 172.17.0.1 instead of host.docker.internal"
    else
        echo "❌ Could not connect to Redis"
        echo ""
        echo "Troubleshooting:"
        echo "1. Ensure Redis is running on the host"
        echo "2. Check if it's listening on 0.0.0.0 (not just 127.0.0.1)"
        echo "3. Verify redis.conf bind setting"
        echo "4. Try using the host's actual IP address instead of host.docker.internal"
    fi
fi

echo ""
echo "🔧 Environment check:"
echo "DATABASE_URL: $DATABASE_URL"
echo "REDIS_URL: $REDIS_URL"
