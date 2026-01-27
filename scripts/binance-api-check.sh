#!/bin/bash

# Binance API credentials
API_KEY="5JhnJJpuLq9EG4w4crAKc1xRfgy8BNBTzNQcuHES8pB1pe4j7vnZmkFXdNAxbUvM"
API_SECRET="Vy6PZW4EiEO0M6l1ZsehZYGngP3VpIcTbZHtyH0bU93ZuC27aHKw426aHN7pKJEC"

# Function to create signed request
binance_signed_request() {
    local endpoint=$1
    local base_url=$2
    local timestamp=$(date +%s)000

    # Create signature
    local signature=$(echo -n "${endpoint}&timestamp=${timestamp}" | openssl dgst -sha256 -hmac "$API_SECRET" | awk '{print $2}')

    # Make request
    local url="${base_url}${endpoint}&timestamp=${timestamp}&signature=${signature}"
    echo "Requesting: $url" >&2
    curl -s -H "X-MBX-APIKEY: $API_KEY" "$url"
}

echo "============================================"
echo "BINANCE API CROSS-CHECK"
echo "============================================"
echo ""

# 1. SPOT Account - Get all balances
echo "1. SPOT ACCOUNT BALANCES:"
echo "-------------------------------------------"
spot_response=$(binance_signed_request "/api/v3/account" "https://api.binance.com")
echo "$spot_response" | jq '.balances[] | select(( (.free | tonumber) + (.locked | tonumber) ) > 0) | {
    asset,
    free,
    locked,
    total: ((.free | tonumber) + (.locked | tonumber) | tostring)
}' 2>/dev/null || echo "$spot_response"
echo ""

# 2. FUTURES Positions - Get position risk
echo "2. FUTURES POSITIONS:"
echo "-------------------------------------------"
futures_response=$(binance_signed_request "/fapi/v2/positionRisk" "https://fapi.binance.com")
echo "$futures_response" | jq '.[] | select(.positionAmt != "0") | {
    symbol,
    positionAmt,
    entryPrice,
    markPrice,
    unRealizedProfit,
    leverage,
    positionSide
}' 2>/dev/null || echo "$futures_response"
echo ""

# 3. Summary
echo "3. SUMMARY:"
echo "-------------------------------------------"
spot_count=$(echo "$spot_response" | jq '[.balances[] | select(( (.free | tonumber) + (.locked | tonumber) ) > 0 and .asset != "USDT" and .asset != "BUSD")] | length' 2>/dev/null || echo "0")
futures_count=$(echo "$futures_response" | jq '[.[] | select(.positionAmt != "0")] | length' 2>/dev/null || echo "0")

echo "Spot positions (non-zero, excluding USDT): $spot_count"
echo "Futures positions (non-zero): $futures_count"
echo "Total positions: $((spot_count + futures_count))"
echo ""
echo "============================================"
