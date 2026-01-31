#!/bin/bash
echo "Starting all services..."

# Instrument-service (must start before market-data)
nohup node /workspace/investment-ai-agent/apps/instrument-service/dist/main.js > /tmp/instrument-service.log 2>&1 &
echo "✓ Instrument-service (3010)"
sleep 3

# Market-data
nohup node /workspace/investment-ai-agent/apps/market-data/dist/main.js > /tmp/market-data.log 2>&1 &
echo "✓ Market-data (3002)"
sleep 3

# Analysis
nohup node /workspace/investment-ai-agent/apps/analysis/dist/main.js > /tmp/analysis.log 2>&1 &
echo "✓ Analysis (3003)"
sleep 3

# Portfolio
nohup node /workspace/investment-ai-agent/apps/portfolio/dist/main.js > /tmp/portfolio.log 2>&1 &
echo "✓ Portfolio (3007)"
sleep 3

# Auth-service
nohup node /workspace/investment-ai-agent/apps/auth-service/dist/main.js > /tmp/auth-service.log 2>&1 &
echo "✓ Auth-service (3008)"
sleep 3

# Dashboard (Next.js)
cd /workspace/investment-ai-agent/apps/dashboard
nohup npm start > /tmp/dashboard-running.log 2>&1 &
echo "✓ Dashboard (3000)"
sleep 5

echo ""
echo "All services started!"
echo ""
ps aux | grep "node.*apps" | grep -v grep
