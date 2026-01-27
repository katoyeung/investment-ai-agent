#!/bin/bash
# Test each service endpoint

echo "🧪 Testing Investment AI Agent Services..."

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

test_endpoint() {
    local service=$1
    local url=$2
    echo -n "Testing $service... "
    if curl -s "$url" > /dev/null 2>&1; then
        echo -e "${GREEN}✓ OK${NC}"
        return 0
    else
        echo -e "${RED}✗ FAILED${NC}"
        return 1
    fi
}

# Test portfolio service
test_endpoint "Portfolio API" "http://localhost:3007/api/health"

# Test market data service
test_endpoint "Market Data API" "http://localhost:3002/api/health"

# Test analysis service
test_endpoint "Analysis API" "http://localhost:3003/api/health"

# Test backtesting service
test_endpoint "Backtesting API" "http://localhost:3005/api/health"

# Test risk engine
test_endpoint "Risk Engine API" "http://localhost:3004/api/health"

# Test notification service
test_endpoint "Notification API" "http://localhost:3006/api/health"

# Test data ingestion
test_endpoint "Data Ingestion API" "http://localhost:3001/api/health"

# Test dashboard
test_endpoint "Dashboard" "http://localhost:3000"

echo ""
echo "📊 Detailed health checks:"
echo "   Portfolio: curl http://localhost:3007/api/health"
echo "   Dashboard: curl http://localhost:3000"
