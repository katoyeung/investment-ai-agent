#!/bin/bash

# Load Test Script for Data Source Stabilization System
# Tests 100 concurrent requests to verify cache performance and system resilience

set -e

BASE_URL="${BASE_URL:-http://localhost:3003}"
SYMBOLS=("AAPL" "TSLA" "MSFT" "GOOGL" "AMZN" "NVDA" "META" "BRK.B" "JPM" "V")
TOTAL_REQUESTS=100
CONCURRENT=20

echo "=========================================="
echo "Load Test: Data Source Stabilization"
echo "=========================================="
echo ""
echo "Configuration:"
echo "  Base URL: $BASE_URL"
echo "  Total Requests: $TOTAL_REQUESTS"
echo "  Concurrent: $CONCURRENT"
echo "  Symbols: ${#SYMBOLS[@]}"
echo ""

# Function to make a single request
make_request() {
    local symbol=$1
    local start=$(date +%s%3N)
    local response=$(curl -s -w "\n%{http_code}" "$BASE_URL/api/ideas/scan" \
        -H "Content-Type: application/json" \
        -d "{\"symbols\":[\"$symbol\"],\"scanType\":\"basic\"}" 2>/dev/null)
    local end=$(date +%s%3N)
    local duration=$((end - start))

    # Extract HTTP status
    local http_code=$(echo "$response" | tail -n1)
    local body=$(echo "$response" | sed '$d')

    # Check if successful
    if [ "$http_code" = "200" ]; then
        echo "SUCCESS:$symbol:$duration"
    else
        echo "ERROR:$symbol:$duration:$http_code"
    fi
}

export -f make_request
export BASE_URL

echo "Warming cache..."
for symbol in "${SYMBOLS[@]}"; do
    make_request "$symbol" > /dev/null 2>&1
done
echo "Cache warmed with ${#SYMBOLS[@]} symbols"
echo ""

echo "Starting load test..."
echo "===================="

# Create temp file for results
RESULTS_FILE=$(mktemp)
PID_FILE=$(mktemp)

# Launch concurrent requests
for i in $(seq 1 $TOTAL_REQUESTS); do
    # Pick random symbol
    symbol=${SYMBOLS[$((RANDOM % ${#SYMBOLS[@]}))]}
    make_request "$symbol" >> "$RESULTS_FILE" &
    echo $! >> "$PID_FILE"

    # Limit concurrent requests
    if [ $((i % CONCURRENT)) -eq 0 ]; then
        wait
    fi
done

# Wait for all background jobs
wait

# Clean up PID file
rm -f "$PID_FILE"

echo ""
echo "===================="
echo "Load Test Complete"
echo "===================="
echo ""

# Analyze results
SUCCESS_COUNT=$(grep -c "^SUCCESS" "$RESULTS_FILE" || true)
ERROR_COUNT=$(grep -c "^ERROR" "$RESULTS_FILE" || true)

echo "Results Summary:"
echo "  Total Requests: $TOTAL_REQUESTS"
echo "  Successful: $SUCCESS_COUNT"
echo "  Failed: $ERROR_COUNT"
echo "  Success Rate: $(awk "BEGIN {printf \"%.2f\", ($SUCCESS_COUNT/$TOTAL_REQUESTS)*100}")%"
echo ""

# Calculate latency statistics
if [ $SUCCESS_COUNT -gt 0 ]; then
    LATENCIES=$(grep "^SUCCESS" "$RESULTS_FILE" | cut -d':' -f3)

    MIN_LATENCY=$(echo "$LATENCIES" | sort -n | head -1)
    MAX_LATENCY=$(echo "$LATENCIES" | sort -n | tail -1)
    AVG_LATENCY=$(echo "$LATENCIES" | awk '{sum+=$1; count++} END {printf "%.0f", sum/count}')
    P50_LATENCY=$(echo "$LATENCIES" | sort -n | awk 'NR==NR/50{print; exit}')
    P95_LATENCY=$(echo "$LATENCIES" | sort -n | awk 'NR==NR*95/100{print; exit}')
    P99_LATENCY=$(echo "$LATENCIES" | sort -n | awk 'NR==NR*99/100{print; exit}')

    echo "Latency Statistics (ms):"
    echo "  Min: $MIN_LATENCY"
    echo "  Max: $MAX_LATENCY"
    echo "  Average: $AVG_LATENCY"
    echo "  P50: $P50_LATENCY"
    echo "  P95: $P95_LATENCY"
    echo "  P99: $P99_LATENCY"
    echo ""
fi

# Show errors if any
if [ $ERROR_COUNT -gt 0 ]; then
    echo "Error Details:"
    grep "^ERROR" "$RESULTS_FILE" | head -10
    if [ $ERROR_COUNT -gt 10 ]; then
        echo "... and $((ERROR_COUNT - 10)) more errors"
    fi
    echo ""
fi

# Performance targets check
echo "Performance Targets:"
if [ $(awk "BEGIN {printf \"%.0f\", ($SUCCESS_COUNT/$TOTAL_REQUESTS)*100}") -ge 95 ]; then
    echo "  ✅ Success Rate ≥95%"
else
    echo "  ❌ Success Rate <95% (FAILED)"
fi

if [ -n "$AVG_LATENCY" ] && [ "$AVG_LATENCY" -lt 5000 ]; then
    echo "  ✅ Average Latency <5s"
else
    echo "  ❌ Average Latency ≥5s (FAILED)"
fi

if [ -n "$P95_LATENCY" ] && [ "$P95_LATENCY" -lt 10000 ]; then
    echo "  ✅ P95 Latency <10s"
else
    echo "  ❌ P95 Latency ≥10s (FAILED)"
fi

# Cleanup
rm -f "$RESULTS_FILE"

echo ""
echo "=========================================="
echo "Load Test Complete!"
echo "=========================================="

# Return exit code based on success rate
if [ $(awk "BEGIN {printf \"%.0f\", ($SUCCESS_COUNT/$TOTAL_REQUESTS)*100}") -ge 95 ]; then
    exit 0
else
    exit 1
fi
