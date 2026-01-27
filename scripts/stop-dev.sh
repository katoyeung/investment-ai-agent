#!/bin/bash

# Investment AI Agent - Stop All Services
# This script cleanly stops all development services

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${YELLOW}Stopping all Investment AI Agent services...${NC}"

# Kill all node processes (careful!)
killall -9 node 2>/dev/null && echo -e "${GREEN}✓ All node processes killed${NC}" || echo -e "${YELLOW}No node processes found${NC}"

# Alternatively, kill specific ports
for port in 3000 3001 3002 3003 3004 3005 3006 3007 3008 3009 3010; do
    fuser -k ${port}/tcp 2>/dev/null || true
done

echo -e "${GREEN}✓ All services stopped${NC}"
