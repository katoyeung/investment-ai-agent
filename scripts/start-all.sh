#!/bin/bash
# Quick start script for all essential services

echo "🚀 Starting Investment AI Agent services..."

cd /workspace/investment-ai-agent

# Start core services
./manage-services.sh start portfolio
./manage-services.sh start analysis
./manage-services.sh start market-data

echo ""
echo "✅ Essential services started!"
echo ""
echo "Service Status:"
./manage-services.sh status | grep -E "portfolio|analysis|market-data"
echo ""
echo "📊 Dashboard: http://localhost:3000"
echo "📈 API Endpoints:"
echo "   - Portfolio: http://localhost:3007"
echo "   - Analysis:  http://localhost:3003"
echo "   - Market:    http://localhost:3002"
echo ""
echo "💡 To monitor services: ./manage-services.sh monitor"
echo "💡 To restart services: ./manage-services.sh restart"
