#!/bin/bash

# Auto-detect the correct host for connecting from Docker container to host services
# and update the .env file automatically

set -e

ENV_FILE="/workspace/investment-ai-agent/.env"

echo "🔍 Detecting correct host for Docker container -> host communication..."

# Test different hosts in order of preference
HOSTS=("host.docker.internal" "172.17.0.1" "127.0.0.1" "localhost")
WORKING_HOST=""

for host in "${HOSTS[@]}"; do
    echo "Testing $host..."

    # Test PostgreSQL
    if PGPASSWORD=investment_password psql -h "$host" -p 5432 -U investment_user -d investment_ai -c "SELECT 1;" > /dev/null 2>&1; then
        echo "  ✅ PostgreSQL responds on $host"

        # Test Redis too
        if redis-cli -h "$host" -p 6379 ping > /dev/null 2>&1; then
            echo "  ✅ Redis responds on $host"
            WORKING_HOST="$host"
            break
        fi
    fi
done

if [ -z "$WORKING_HOST" ]; then
    echo "❌ Could not find a working host configuration!"
    echo ""
    echo "Manual steps:"
    echo "1. Ensure PostgreSQL and Redis are running on the host"
    echo "2. Check they're listening on 0.0.0.0 (not just 127.0.0.1)"
    echo "3. Find your host's IP: ip addr show | grep inet"
    echo "4. Update .env manually with the correct host"
    exit 1
fi

echo ""
echo "✅ Found working host: $WORKING_HOST"
echo "📝 Updating .env file..."

# Backup existing .env
cp "$ENV_FILE" "${ENV_FILE}.backup"

# Update DATABASE_URL
sed -i "s/DATABASE_URL=postgresql:\/\/investment_user:investment_password@[^:]*:5432\//DATABASE_URL=postgresql:\/\/investment_user:investment_password@${WORKING_HOST}:5432\//" "$ENV_FILE"

# Update DATABASE_HOST if it exists
if grep -q "DATABASE_HOST=" "$ENV_FILE"; then
    sed -i "s/DATABASE_HOST=.*/DATABASE_HOST=${WORKING_HOST}/" "$ENV_FILE"
fi

# Update REDIS_URL
sed -i "s|redis://[^:]*:6379|redis://${WORKING_HOST}:6379|" "$ENV_FILE"

# Update REDIS_HOST if it exists
if grep -q "REDIS_HOST=" "$ENV_FILE"; then
    sed -i "s/REDIS_HOST=.*/REDIS_HOST=${WORKING_HOST}/" "$ENV_FILE"
fi

echo "✅ .env file updated successfully!"
echo ""
echo "Testing connections with new configuration..."

# Test again
if PGPASSWORD=investment_password psql -h "$WORKING_HOST" -p 5432 -U investment_user -d investment_ai -c "SELECT 'PostgreSQL OK';" 2>&1 | grep -q "PostgreSQL OK"; then
    echo "✅ PostgreSQL connection verified"
else
    echo "⚠️  Warning: PostgreSQL test failed"
fi

if redis-cli -h "$WORKING_HOST" -p 6379 ping 2>&1 | grep -q "PONG"; then
    echo "✅ Redis connection verified"
else
    echo "⚠️  Warning: Redis test failed"
fi

echo ""
echo "🎉 Setup complete! Your .env file is configured for: $WORKING_HOST"
echo ""
echo "To revert, use: cp ${ENV_FILE}.backup $ENV_FILE"
