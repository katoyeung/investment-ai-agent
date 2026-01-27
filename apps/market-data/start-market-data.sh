#!/bin/bash
export DATABASE_URL="postgresql://investment_user:investment_password@host.docker.internal:15432/investment_ai?schema=public"
cd /workspace/investment-ai-agent/apps/market-data
node dist/main
