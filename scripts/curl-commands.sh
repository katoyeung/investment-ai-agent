#!/bin/bash

# Binance API credentials
API_KEY="5JhnJJpuLq9EG4w4crAKc1xRfgy8BNBTzNQcuHES8pB1pe4j7vnZmkFXdNAxbUvM"
API_SECRET="Vy6PZW4EiEO0M6l1ZsehZYGngP3VpIcTbZHtyH0bU93ZuC27aHKw426aHN7pKJEC"

echo "============================================"
echo "BINANCE API CURL COMMANDS"
echo "============================================"
echo ""
echo "These are the curl commands to call Binance API directly:"
echo ""

# Get current timestamp
TIMESTAMP=$(date +%s)000

# 1. SPOT Account endpoint
echo "1. SPOT ACCOUNT (all balances):"
echo "-------------------------------------------"
SIGNATURE_SPOT=$(echo -n "timestamp=${TIMESTAMP}" | openssl dgst -sha256 -hmac "$API_SECRET" | awk '{print $2}')
echo "curl -s -H \"X-MBX-APIKEY: ${API_KEY}\" \\"
echo "  \"https://api.binance.com/api/v3/account?timestamp=${TIMESTAMP}&signature=${SIGNATURE_SPOT}\""
echo ""

# 2. FUTURES Positions endpoint
echo "2. FUTURES POSITIONS (position risk):"
echo "-------------------------------------------"
SIGNATURE_FUTURES=$(echo -n "timestamp=${TIMESTAMP}" | openssl dgst -sha256 -hmac "$API_SECRET" | awk '{print $2}')
echo "curl -s -H \"X-MBX-APIKEY: ${API_KEY}\" \\"
echo "  \"https://fapi.binance.com/fapi/v2/positionRisk?timestamp=${TIMESTAMP}&signature=${SIGNATURE_FUTURES}\""
echo ""

echo "============================================"
echo "RUNNING THE COMMANDS NOW:"
echo "============================================"
echo ""

# Actually run the commands
echo "1. SPOT ACCOUNT RESULT:"
echo "-------------------------------------------"
curl -s -H "X-MBX-APIKEY: ${API_KEY}" \
  "https://api.binance.com/api/v3/account?timestamp=${TIMESTAMP}&signature=${SIGNATURE_SPOT}" | jq '.balances[] | select(( (.free | tonumber) + (.locked | tonumber) ) > 0 and .asset != "USDT" and .asset != "BUSD") | {asset, free, locked, total: ((.free | tonumber) + (.locked | tonumber) | tostring)}'
echo ""

echo "2. FUTURES POSITIONS RESULT:"
echo "-------------------------------------------"
curl -s -H "X-MBX-APIKEY: ${API_KEY}" \
  "https://fapi.binance.com/fapi/v2/positionRisk?timestamp=${TIMESTAMP}&signature=${SIGNATURE_FUTURES}" | jq '.[] | select(.positionAmt != "0") | {symbol, positionAmt, entryPrice, markPrice, unRealizedProfit}'
echo ""

echo "============================================"
