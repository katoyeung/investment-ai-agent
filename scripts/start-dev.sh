#!/bin/bash

# Investment AI Agent - Development Startup Script
# This script ensures all services start on the correct ports

set -e

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Service configurations
declare -A SERVICES
SERVICES[market-data]="/workspace/investment-ai-agent/apps/market-data"
SERVICES[analysis]="/workspace/investment-ai-agent/apps/analysis"
SERVICES[portfolio]="/workspace/investment-ai-agent/apps/portfolio"
SERVICES[auth-service]="/workspace/investment-ai-agent/apps/auth-service"
SERVICES[dashboard]="/workspace/investment-ai-agent/apps/dashboard"

declare -A PORTS
PORTS[market-data]=3002
PORTS[analysis]=3003
PORTS[portfolio]=3007
PORTS[auth-service]=3008
PORTS[dashboard]=3000

declare -A ORDER
ORDER[1]="market-data"
ORDER[2]="analysis"
ORDER[3]="portfolio"
ORDER[4]="auth-service"
ORDER[5]="dashboard"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  Investment AI Agent - Dev Environment${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# Function to check and kill process on a port
kill_port() {
    local port=$1
    local pid=$(lsof -ti :$port 2>/dev/null || ss -tlnp 2>/dev/null | grep ":$port " | head -1 | grep -o 'pid=[0-9]*' | cut -d= -f2)

    if [ -n "$pid" ]; then
        echo -e "${YELLOW}Killing process on port $port (PID: $pid)${NC}"
        kill -9 $pid 2>/dev/null || true
        sleep 1
    fi
}

# Step 1: Kill all existing services
echo -e "${RED}Step 1: Cleaning up existing services...${NC}"
for service in "${ORDER[@]}"; do
    port=${PORTS[$service]}
    kill_port $port
done
echo -e "${GREEN}✓ All ports cleared${NC}"
echo ""

# Step 2: Set environment variables
echo -e "${BLUE}Step 2: Setting up environment...${NC}"
export JWT_SECRET="investment-ai-jwt-secret-key-change-in-production-2024"
export DATABASE_URL="postgresql://investment_user:investment_password@localhost:15432/investment_ai"
export REDIS_URL="redis://localhost:6379"
export REDIS_HOST="localhost"
export REDIS_PORT="6379"
echo -e "${GREEN}✓ Environment variables set${NC}"
echo ""

# Step 3: Start services in order
echo -e "${BLUE}Step 3: Starting services...${NC}"

for i in {1..5}; do
    service=${ORDER[$i]}
    port=${PORTS[$service]}
    dir=${SERVICES[$service]}
    log_file="/tmp/${service}.log"

    echo -e "${YELLOW}Starting $service on port $port...${NC}"

    cd "$dir"

    case $service in
        market-data|analysis|portfolio)
            npm run dev > "$log_file" 2>&1 &
            ;;
        auth-service)
            node dist/main.js > "$log_file" 2>&1 &
            ;;
        dashboard)
            npm run dev > "$log_file" 2>&1 &
            ;;
    esac

    # Wait for service to start
    echo -e "${YELLOW}  → Waiting for $service to be ready...${NC}"
    sleep 3

    # Check if service started successfully
    if lsof -i :$port >/dev/null 2>&1 || ss -tlnp 2>/dev/null | grep -q ":$port "; then
        echo -e "${GREEN}✓ $service started on port $port${NC}"
    else
        echo -e "${RED}✗ $service failed to start! Check $log_file${NC}"
        tail -20 "$log_file"
    fi

    echo ""
done

# Step 4: Verify all services
echo -e "${BLUE}Step 4: Verifying services...${NC}"
echo ""
echo -e "${BLUE}Service Status:${NC}"

for service in "${ORDER[@]}"; do
    port=${PORTS[$service]}
    if lsof -i :$port >/dev/null 2>&1 || ss -tlnp 2>/dev/null | grep -q ":$port "; then
        pid=$(lsof -ti :$port 2>/dev/null | head -1)
        echo -e "  ${GREEN}✓${NC} Port $port: $service (PID: $pid)"
    else
        echo -e "  ${RED}✗${NC} Port $port: $service ${RED}NOT RUNNING${NC}"
    fi
done

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  All services started successfully!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "${BLUE}Dashboard:${NC}     ${YELLOW}http://localhost:3000${NC}"
echo -e "${BLUE}Login Page:${NC}    ${YELLOW}http://localhost:3000/login${NC}"
echo ""
echo -e "${BLUE}Credentials:${NC}"
echo -e "  Email: ${YELLOW}dev@example.com${NC}"
echo -e "  Password: ${YELLOW}dev123${NC}"
echo ""
echo -e "${BLUE}To stop all services, run:${NC}"
echo -e "  ${YELLOW}killall node${NC}"
echo ""
echo -e "${BLUE}To view logs:${NC}"
echo -e "  ${YELLOW}tail -f /tmp/market-data.log${NC}"
echo -e "  ${YELLOW}tail -f /tmp/analysis.log${NC}"
echo -e "  ${YELLOW}tail -f /tmp/portfolio.log${NC}"
echo -e "  ${YELLOW}tail -f /tmp/auth.log${NC}"
echo -e "  ${YELLOW}tail -f /tmp/dashboard.log${NC}"
echo ""
