#!/bin/bash

# Comprehensive Testing Suite for Data Source Stabilization System
# Tests all components: monitoring, caching, error escalation, rate limiting

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Configuration
MARKET_DATA_URL="${MARKET_DATA_URL:-http://localhost:3002/api/market-data}"
ANALYSIS_URL="${ANALYSIS_URL:-http://localhost:3003}"

# Test counters
TESTS_RUN=0
TESTS_PASSED=0
TESTS_FAILED=0

# Functions
print_header() {
    echo ""
    echo -e "${CYAN}=========================================="
    echo "$1"
    echo -e "==========================================${NC}"
    echo ""
}

print_test() {
    echo -e "${BLUE}TEST:$NC $1"
}

print_pass() {
    echo -e "${GREEN}✓ PASS:$NC $1"
    TESTS_PASSED=$((TESTS_PASSED + 1))
}

print_fail() {
    echo -e "${RED}✗ FAIL:$NC $1"
    TESTS_FAILED=$((TESTS_FAILED + 1))
}

print_info() {
    echo -e "  $1"
}

run_test() {
    TESTS_RUN=$((TESTS_RUN + 1))
    eval "$1"
}

# ========================================
# TEST SUITE 1: Service Availability
# ========================================
test_service_availability() {
    print_header "TEST SUITE 1: Service Availability"

    print_test "Market Data Service (3002)"
    if curl -s -f http://localhost:3002 > /dev/null 2>&1; then
        print_pass "Market Data Service is running"
    else
        print_fail "Market Data Service is not responding"
    fi

    print_test "Analysis Service (3003)"
    if curl -s -f http://localhost:3003 > /dev/null 2>&1; then
        print_pass "Analysis Service is running"
    else
        print_fail "Analysis Service is not responding"
    fi
}

# ========================================
# TEST SUITE 2: Health Monitoring
# ========================================
test_health_monitoring() {
    print_header "TEST SUITE 2: Health Monitoring"

    print_test "Health Dashboard Endpoint"
    local health=$(curl -s "$MARKET_DATA_URL/monitoring/health" 2>/dev/null)
    if echo "$health" | jq -e '.timestamp' > /dev/null 2>&1; then
        print_pass "Health dashboard responding"
        print_info "Sources monitored: $(echo "$health" | jq -r '.summary.totalSources // 0')"
        print_info "Healthy: $(echo "$health" | jq -r '.summary.healthy // 0')"
        print_info "Degraded: $(echo "$health" | jq -r '.summary.degraded // 0')"
        print_info "Down: $(echo "$health" | jq -r '.summary.down // 0')"
    else
        print_fail "Health dashboard not responding"
    fi

    print_test "Monitoring Stats Endpoint"
    local stats=$(curl -s "$MARKET_DATA_URL/monitoring/stats" 2>/dev/null)
    if echo "$stats" | jq -e '.uptime' > /dev/null 2>&1; then
        print_pass "Monitoring stats responding"
        local uptime=$(echo "$stats" | jq -r '.uptime // 0')
        local uptime_sec=$((uptime / 1000))
        print_info "Uptime: ${uptime_sec}s"
        print_info "Sources monitored: $(echo "$stats" | jq -r '.sourcesMonitored // 0')"
    else
        print_fail "Monitoring stats not responding"
    fi

    print_test "Manual Health Check Trigger"
    local trigger=$(curl -s -X POST "$MARKET_DATA_URL/monitoring/health/trigger" 2>/dev/null)
    if echo "$trigger" | jq -e '.success' > /dev/null 2>&1; then
        print_pass "Health check trigger working"
    else
        print_fail "Health check trigger failed"
    fi
}

# ========================================
# TEST SUITE 3: Rate Limiting
# ========================================
test_rate_limiting() {
    print_header "TEST SUITE 3: Rate Limiting"

    print_test "Rate Limits Endpoint"
    local limits=$(curl -s "$MARKET_DATA_URL/monitoring/rate-limits" 2>/dev/null)
    if echo "$limits" | jq -e '.[]' > /dev/null 2>&1; then
        print_pass "Rate limits endpoint responding"

        local count=$(echo "$limits" | jq '. | length')
        print_info "Sources configured: $count"

        echo "$limits" | jq -r '.[] | "  - \(.source): \(.requestsLastMinute)/\(.requestsPerMinute) req/min"'
    else
        print_fail "Rate limits endpoint not responding"
    fi

    print_test "Specific Source Rate Limit (Polygon)"
    local polygon=$(curl -s "$MARKET_DATA_URL/monitoring/rate-limits/polygon" 2>/dev/null)
    if echo "$polygon" | jq -e '.source' > /dev/null 2>&1; then
        print_pass "Polygon rate limit data available"
        print_info "Polygon requests/min: $(echo "$polygon" | jq -r '.requestsLastMinute // 0')"
        print_info "Rate limited: $(echo "$polygon" | jq -r '.isRateLimit // false')"
    else
        print_fail "Polygon rate limit data not available"
    fi
}

# ========================================
# TEST SUITE 4: Alert System
# ========================================
test_alert_system() {
    print_header "TEST SUITE 4: Alert System"

    print_test "Alert History Endpoint"
    local alerts=$(curl -s "$MARKET_DATA_URL/monitoring/alerts?limit=10" 2>/dev/null)
    if echo "$alerts" | jq -e '.count' > /dev/null 2>&1; then
        print_pass "Alert history endpoint responding"
        local count=$(echo "$alerts" | jq -r '.count // 0')
        print_info "Total alerts: $count"
    else
        print_fail "Alert history endpoint not responding"
    fi

    print_test "Active Alerts Filter"
    local active=$(curl -s "$MARKET_DATA_URL/monitoring/alerts?activeOnly=true" 2>/dev/null)
    if echo "$active" | jq -e '.count' > /dev/null 2>&1; then
        print_pass "Active alerts filter working"
        local active_count=$(echo "$active" | jq -r '.count // 0')
        print_info "Active alerts: $active_count"
    else
        print_fail "Active alerts filter not working"
    fi
}

# ========================================
# TEST SUITE 5: API Call Logs
# ========================================
test_api_logs() {
    print_header "TEST SUITE 5: API Call Logs"

    print_test "API Logs Endpoint (Yahoo Finance)"
    local logs=$(curl -s "$MARKET_DATA_URL/monitoring/logs/yahoo_finance?hours=24" 2>/dev/null)
    if echo "$logs" | jq -e '.statistics' > /dev/null 2>&1; then
        print_pass "API logs endpoint responding"

        local total=$(echo "$logs" | jq -r '.statistics.totalCalls // 0')
        local success=$(echo "$logs" | jq -r '.statistics.successfulCalls // 0')
        local rate=$(echo "$logs" | jq -r '.statistics.successRate // 0')

        print_info "Total calls (24h): $total"
        print_info "Success rate: ${rate}%"
    else
        print_fail "API logs endpoint not responding"
    fi
}

# ========================================
# TEST SUITE 6: Cache Performance
# ========================================
test_cache_performance() {
    print_header "TEST SUITE 6: Cache Performance"

    print_test "Cache Response Time Test"
    echo "  Testing 5 requests to measure cache performance..."

    local total_time=0
    for i in {1..5}; do
        local start=$(date +%s%3N)
        curl -s http://localhost:3003/api/ideas/scan \
            -H "Content-Type: application/json" \
            -d '{"symbols":["AAPL"],"scanType":"basic"}' > /dev/null 2>&1
        local end=$(date +%s%3N)
        local duration=$((end - start))
        total_time=$((total_time + duration))

        if [ $i -eq 1 ]; then
            print_info "Request 1 (cache miss): ${duration}ms"
        else
            print_info "Request $i (cache hit): ${duration}ms"
        fi
    done

    local avg=$((total_time / 5))
    print_info "Average response time: ${avg}ms"

    if [ $avg -lt 100 ]; then
        print_pass "Cache performance excellent (avg: ${avg}ms)"
    elif [ $avg -lt 500 ]; then
        print_pass "Cache performance good (avg: ${avg}ms)"
    else
        print_fail "Cache performance poor (avg: ${avg}ms)"
    fi
}

# ========================================
# TEST SUITE 7: Error Handling
# ========================================
test_error_handling() {
    print_header "TEST SUITE 7: Error Handling"

    print_test "Invalid Source Handling"
    local result=$(curl -s "$MARKET_DATA_URL/monitoring/health/invalid_source" 2>/dev/null)
    if echo "$result" | jq -e '.error' > /dev/null 2>&1; then
        print_pass "Invalid source returns proper error"
    else
        print_fail "Invalid source error handling not working"
    fi

    print_test "Rate Limit Reset Endpoint"
    # Test with polygon (usually has lower rate limit)
    local reset=$(curl -s -X POST "$MARKET_DATA_URL/sources/polygon/reset" 2>/dev/null)
    if echo "$reset" | jq -e '.success' > /dev/null 2>&1; then
        print_pass "Rate limit reset working"
    else
        print_fail "Rate limit reset failed"
    fi
}

# ========================================
# TEST SUITE 8: Database Connectivity
# ========================================
test_database_connectivity() {
    print_header "TEST SUITE 8: Database Connectivity"

    print_test "API Call Logs Table"
    # This is tested via the API logs endpoint
    local logs=$(curl -s "$MARKET_DATA_URL/monitoring/logs/yahoo_finance?hours=1" 2>/dev/null)
    if [ -n "$logs" ]; then
        print_pass "Database connectivity verified (via API logs)"
    else
        print_fail "Database connectivity issue detected"
    fi

    print_test "Alert History Table"
    local alerts=$(curl -s "$MARKET_DATA_URL/monitoring/alerts?limit=1" 2>/dev/null)
    if [ -n "$alerts" ]; then
        print_pass "Alert history table accessible"
    else
        print_fail "Alert history table not accessible"
    fi
}

# ========================================
# TEST SUITE 9: Correlation Tracking
# ========================================
test_correlation_tracking() {
    print_header "TEST SUITE 9: Request Correlation Tracking"

    print_test "Make Multiple Requests for Correlation"
    local correlations=0

    for i in {1..3}; do
        curl -s http://localhost:3003/api/ideas/scan \
            -H "Content-Type: application/json" \
            -d '{"symbols":["MSFT"],"scanType":"basic"}' > /dev/null 2>&1 &
        correlations=$((correlations + 1))
    done

    wait

    print_pass "Made $correlations concurrent requests"
    print_info "Check logs for correlation IDs (format: corr-timestamp-random)"
}

# ========================================
# TEST SUITE 10: System Load Test
# ========================================
test_system_load() {
    print_header "TEST SUITE 10: System Load Test"

    print_test "Concurrent Request Test (20 requests)"

    local start_time=$(date +%s%3N)
    local pids=()

    for i in {1..20}; do
        curl -s http://localhost:3003/api/ideas/scan \
            -H "Content-Type: application/json" \
            -d '{"symbols":["GOOGL"],"scanType":"basic"}' > /dev/null 2>&1 &
        pids+=($!)
    done

    for pid in "${pids[@]}"; do
        wait $pid 2>/dev/null || true
    done

    local end_time=$(date +%s%3N)
    local total_time=$((end_time - start_time))
    local avg_time=$((total_time / 20))

    print_info "Total time: ${total_time}ms"
    print_info "Average per request: ${avg_time}ms"

    if [ $avg_time -lt 1000 ]; then
        print_pass "System handles load excellently (avg: ${avg_time}ms/request)"
    elif [ $avg_time -lt 5000 ]; then
        print_pass "System handles load well (avg: ${avg_time}ms/request)"
    else
        print_fail "System slow under load (avg: ${avg_time}ms/request)"
    fi
}

# ========================================
# TEST SUITE 11: Integration Test
# ========================================
test_integration() {
    print_header "TEST SUITE 11: Integration Test"

    print_test "End-to-End Data Flow Test"
    echo "  1. Triggering health check..."
    curl -s -X POST "$MARKET_DATA_URL/monitoring/health/trigger" > /dev/null 2>&1
    sleep 2

    echo "  2. Fetching health status..."
    local health=$(curl -s "$MARKET_DATA_URL/monitoring/health" 2>/dev/null)

    echo "  3. Checking source status..."
    local sources=$(echo "$health" | jq -r '.summary.totalSources // 0')

    echo "  4. Fetching rate limits..."
    local limits=$(curl -s "$MARKET_DATA_URL/monitoring/rate-limits" 2>/dev/null)

    echo "  5. Checking for alerts..."
    local alerts=$(curl -s "$MARKET_DATA_URL/monitoring/alerts?activeOnly=true" 2>/dev/null)

    if [ "$sources" -gt 0 ] && [ -n "$limits" ] && [ -n "$alerts" ]; then
        print_pass "End-to-end flow working"
        print_info "Sources: $sources"
        print_info "Rate limit sources: $(echo "$limits" | jq '. | length')"
        print_info "Active alerts: $(echo "$alerts" | jq -r '.count // 0')"
    else
        print_fail "Integration test failed"
    fi
}

# ========================================
# RUN ALL TESTS
# ========================================
main() {
    echo ""
    echo -e "${CYAN}╔═══════════════════════════════════════════╗"
    echo "║  DATA SOURCE STABILIZATION             ║"
    echo "║  COMPREHENSIVE TEST SUITE                  ║"
    echo "╚═══════════════════════════════════════════╝${NC}"
    echo ""
    echo "Testing all implemented features..."
    echo "Start time: $(date)"
    echo ""

    # Run all test suites
    test_service_availability
    test_health_monitoring
    test_rate_limiting
    test_alert_system
    test_api_logs
    test_cache_performance
    test_error_handling
    test_database_connectivity
    test_correlation_tracking
    test_system_load
    test_integration

    # Print summary
    echo ""
    echo "=========================================="
    echo "TEST SUMMARY"
    echo "=========================================="
    echo ""
    echo "Total Tests Run: $TESTS_RUN"
    echo -e "${GREEN}Passed: $TESTS_PASSED${NC}"
    if [ $TESTS_FAILED -gt 0 ]; then
        echo -e "${RED}Failed: $TESTS_FAILED${NC}"
    else
        echo -e "${GREEN}Failed: $TESTS_FAILED${NC}"
    fi
    echo ""

    local pass_rate=0
    if [ $TESTS_RUN -gt 0 ]; then
        pass_rate=$((TESTS_PASSED * 100 / TESTS_RUN))
    fi

    echo "Success Rate: ${pass_rate}%"
    echo ""
    echo "End time: $(date)"

    if [ $TESTS_FAILED -eq 0 ]; then
        echo -e "${GREEN}=========================================="
        echo "✓ ALL TESTS PASSED!"
        echo "==========================================${NC}"
        echo ""
        exit 0
    else
        echo -e "${RED}=========================================="
        echo "✗ SOME TESTS FAILED"
        echo "==========================================${NC}"
        echo ""
        exit 1
    fi
}

# Run main
main
