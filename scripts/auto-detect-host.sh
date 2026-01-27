#!/bin/bash

# Auto-detect the correct host for Docker container to connect to host services
# Supports: OrbStack, Docker Desktop (Mac/Windows), Linux Docker

ENV_FILE="/workspace/investment-ai-agent/.env"

echo "🔍 Auto-detecting host connection for Docker container..."

# Array of possible hosts to try
# - 127.0.1.1: OrbStack
# - host.docker.internal: Docker Desktop (Mac/Windows)
# - 172.17.0.1: Docker default bridge gateway on Linux
# - <gateway>: Current network gateway
declare -a HOSTS=("127.0.1.1" "host.docker.internal" "172.17.0.1")

# Get gateway IP as last resort
GATEWAY=$(ip route | grep default | awk '{print $3}' | head -1)
if [ -n "$GATEWAY" ]; then
    HOSTS+=("$GATEWAY")
fi

WORKING_HOST=""
WORKING_PORT=""

echo "Testing connection candidates..."
for host in "${HOSTS[@]}"; do
    echo -n "  Testing $host:5432 ... "

    # Try to connect using Node.js
    if node -e "require('net').createConnection({host: '$host', port: 5432}).on('connect', () => {process.exit(0)}).on('error', () => {process.exit(1)})" 2>/dev/null; then
        echo "✅"
        WORKING_HOST="$host"
        break
    else
        echo "❌"
    fi
done

if [ -z "$WORKING_HOST" ]; then
    echo ""
    echo "❌ Could not auto-detect working host!"
    echo ""
    echo "Manual configuration required:"
    echo "1. Find your host's IP: ip route | grep default"
    echo "2. Update DATABASE_HOST and REDIS_HOST in .env"
    exit 1
fi

echo ""
echo "✅ Found working host: $WORKING_HOST"
echo "📝 Updating $ENV_FILE..."

# Backup
cp "$ENV_FILE" "${ENV_FILE}.backup.$(date +%s)"

# Update all relevant variables
sed -i "s|DATABASE_URL=postgresql://investment_user:investment_password@[^:]*:5432|DATABASE_URL=postgresql://investment_user:investment_password@${WORKING_HOST}:5432|" "$ENV_FILE"
sed -i "s|DATABASE_HOST=.*|DATABASE_HOST=${WORKING_HOST}|" "$ENV_FILE"
sed -i "s|REDIS_URL=redis://[^:]*:6379|REDIS_URL=redis://${WORKING_HOST}:6379|" "$ENV_FILE"
sed -i "s|REDIS_HOST=.*|REDIS_HOST=${WORKING_HOST}|" "$ENV_FILE"

echo "✅ Configuration updated!"
echo ""
echo "Testing final configuration..."
DATABASE_HOST="$WORKING_HOST" REDIS_HOST="$WORKING_HOST" node /workspace/investment-ai-agent/verify-connections.js

echo ""
echo "🎉 Done! Using host: $WORKING_HOST"
