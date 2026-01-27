#!/bin/bash

# Monitoring and Diagnostic Utilities
# Collection of helpful scripts for monitoring and managing the data source stabilization system

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
MARKET_DATA_URL="${MARKET_DATA_URL:-http://localhost:3002/api/market-data}"
ANALYSIS_URL="${ANALYSIS_URL:-http://localhost:3003}"

# Function to print colored output
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ $1${NC}"
}

# Function to check service health
check_service_health() {
    local url=$1
    local name=$2

    if curl -s "$url" > /dev/null 2>&1; then
        print_success "$name is running"
        return 0
    else
        print_error "$name is not responding"
        return 1
    fi
}

# Command: health
# Show overall system health
cmd_health() {
    echo "=========================================="
    echo "System Health Check"
    echo "=========================================="
    echo ""

    # Check services
    check_service_health "http://localhost:3002" "Market Data Service (3002)"
    check_service_health "http://localhost:3003" "Analysis Service (3003)"

    echo ""
    echo "=========================================="
    echo "Data Sources Status"
    echo "=========================================="

    local health=$(curl -s "$MARKET_DATA_URL/monitoring/health" 2>/dev/null || echo '{}')
    echo "$health" | jq -r '
        if .summary then
            "Total Sources: \(.summary.totalSources)",
            "Healthy: \(.summary.healthy)",
            "Degraded: \(.summary.degraded)",
            "Down: \(.summary.down)",
            "Active Alerts: \(.summary.activeAlerts)"
        else
            "Unable to fetch health status"
        end
    ' 2>/dev/null || echo "Unable to parse health status"

    echo ""
    echo "Source Details:"
    echo "$health" | jq -r '.sources[]? | "\(.source): \(.status) (success rate: \(.successRate)%)"' 2>/dev/null || echo "No source details available"

    echo ""
}

# Command: alerts
# Show recent alerts
cmd_alerts() {
    local active_only="${1:-false}"
    local limit="${2:-20}"

    echo "=========================================="
    echo "Alert History"
    echo "=========================================="
    echo ""

    local url="$MARKET_DATA_URL/monitoring/alerts?limit=$limit"
    if [ "$active_only" = "true" ]; then
        url="$url&activeOnly=true"
    fi

    local alerts=$(curl -s "$url" 2>/dev/null || echo '{}')
    local count=$(echo "$alerts" | jq '.count // 0')

    echo "Total: $count alerts"
    echo ""

    if [ "$count" -gt 0 ]; then
        echo "$alerts" | jq -r '.alerts[] | "[\(.severity // "UNKNOWN")] \(.message) - \(.createdAt)"' 2>/dev/null
    else
        print_info "No alerts found"
    fi

    echo ""
}

# Command: rate-limits
# Show rate limit status for all sources
cmd_rate_limits() {
    echo "=========================================="
    echo "Rate Limit Status"
    echo "=========================================="
    echo ""

    local limits=$(curl -s "$MARKET_DATA_URL/monitoring/rate-limits" 2>/dev/null || echo '[]')

    echo "$limits" | jq -r '.[] |
        "\(.source):\n  Requests/Min: \(.requestsLastMinute)/\(.requestsPerMinute)\n  Requests/Hour: \(.requestsLastHour)/\(.requestsPerHour)\n  Rate Limited: \(.isRateLimited)\n  Last Fetch: \(.lastSuccessfulFetch // "N/A")\n"'
    echo ""
}

# Command: reset-rate-limit
# Reset rate limit for a source
cmd_reset_rate_limit() {
    local source="$1"

    if [ -z "$source" ]; then
        print_error "Usage: $0 reset-rate-limit <source>"
        echo ""
        echo "Available sources:"
        echo "  - polygon"
        echo "  - yahoo_finance"
        echo "  - binance"
        return 1
    fi

    echo "Resetting rate limit for: $source"
    echo ""

    local result=$(curl -s -X POST "$MARKET_DATA_URL/sources/$source/reset" 2>/dev/null || echo '{}')

    if echo "$result" | jq -e '.success' > /dev/null 2>&1; then
        print_success "$(echo "$result" | jq -r '.message // "Rate limit reset successfully"')"
    else
        print_error "Failed to reset rate limit"
        echo "$result"
        return 1
    fi

    echo ""
}

# Command: trigger-health-check
# Manually trigger a health check
cmd_trigger_health_check() {
    echo "Triggering manual health check..."
    echo ""

    local result=$(curl -s -X POST "$MARKET_DATA_URL/monitoring/health/trigger" 2>/dev/null || echo '{}')

    if echo "$result" | jq -e '.success' > /dev/null 2>&1; then
        print_success "Health check triggered"
        echo ""
        echo "Waiting for results..."
        sleep 3

        echo ""
        echo "Updated health status:"
        cmd_health
    else
        print_error "Failed to trigger health check"
        echo "$result"
        return 1
    fi
}

# Command: api-logs
# Show API call logs for a source
cmd_api_logs() {
    local source="${1:-yahoo_finance}"
    local hours="${2:-1}"

    echo "=========================================="
    echo "API Call Logs: $source"
    echo "=========================================="
    echo ""

    local logs=$(curl -s "$MARKET_DATA_URL/monitoring/logs/$source?hours=$hours" 2>/dev/null || echo '{}')

    echo "Statistics:"
    echo "$logs" | jq '.statistics' 2>/dev/null || echo "No statistics available"
    echo ""

    local count=$(echo "$logs" | jq '.logs | length' 2>/dev/null || echo 0)
    echo "Recent logs (last $count):"
    echo "$logs" | jq -r '.logs[]? | "[\(.timestamp)] \(.success // "FAIL") - \(.method // "unknown") (\(.latencyMs // 0)ms)"' 2>/dev/null | head -20

    if [ "$count" -gt 20 ]; then
        echo "... and $((count - 20)) more logs"
    fi

    echo ""
}

# Command: cache-stats
# Show cache statistics (requires analysis service logs)
cmd_cache_stats() {
    echo "=========================================="
    echo "Cache Statistics"
    echo "=========================================="
    echo ""

    print_info "Cache stats are available in analysis service logs"
    echo "Look for lines containing 'Cache HIT' or 'Cache MISS'"
    echo ""
    echo "To view logs:"
    echo "  tail -f /path/to/analysis.service.log | grep -i cache"
    echo ""
}

# Command: diagnose
# Run diagnostic checks
cmd_diagnose() {
    echo "=========================================="
    echo "System Diagnostics"
    echo "=========================================="
    echo ""

    # Check 1: Service availability
    echo "1. Service Availability:"
    check_service_health "http://localhost:3002" "  Market Data (3002)"
    check_service_health "http://localhost:3003" "  Analysis Service (3003)"
    echo ""

    # Check 2: Source health
    echo "2. Source Health:"
    local health=$(curl -s "$MARKET_DATA_URL/monitoring/health" 2>/dev/null || echo '{}')
    local down=$(echo "$health" | jq -r '.summary.down // 0')
    local degraded=$(echo "$health" | jq -r '.summary.degraded // 0')

    if [ "$down" -gt 0 ]; then
        print_error "$down source(s) are DOWN"
    else
        print_success "No sources are DOWN"
    fi

    if [ "$degraded" -gt 0 ]; then
        print_warning "$degraded source(s) are DEGRADED"
    else
        print_success "No sources are DEGRADED"
    fi
    echo ""

    # Check 3: Rate limits
    echo "3. Rate Limit Status:"
    local limits=$(curl -s "$MARKET_DATA_URL/monitoring/rate-limits" 2>/dev/null || echo '[]')
    local rate_limited=$(echo "$limits" | jq '[.[] | select(.isRateLimit == true)] | length' 2>/dev/null || echo 0)

    if [ "$rate_limited" -gt 0 ]; then
        print_warning "$rate_limited source(s) are rate limited"
    else
        print_success "No sources are rate limited"
    fi
    echo ""

    # Check 4: Active alerts
    echo "4. Active Alerts:"
    local alerts=$(curl -s "$MARKET_DATA_URL/monitoring/alerts?activeOnly=true&limit=1" 2>/dev/null || echo '{}')
    local alert_count=$(echo "$alerts" | jq '.count // 0' 2>/dev/null || echo 0)

    if [ "$alert_count" -gt 0 ]; then
        print_warning "$alert_count active alert(s)"
    else
        print_success "No active alerts"
    fi
    echo ""

    # Summary
    echo "=========================================="
    echo "Diagnostic Summary"
    echo "=========================================="

    local issues=0
    [ "$down" -gt 0 ] && issues=$((issues + 1))
    [ "$degraded" -gt 0 ] && issues=$((issues + 1))
    [ "$rate_limited" -gt 0 ] && issues=$((issues + 1))
    [ "$alert_count" -gt 0 ] && issues=$((issues + 1))

    if [ "$issues" -eq 0 ]; then
        print_success "All systems operational"
    else
        print_warning "$issues issue(s) detected"
    fi

    echo ""
}

# Command: help
# Show usage information
cmd_help() {
    cat << EOF
Monitoring and Diagnostic Utilities

Usage: $0 <command> [arguments]

Commands:
  health                   Show overall system health
  alerts [active-only]     Show alert history
                           Add 'true' to show only active alerts
  rate-limits              Show rate limit status for all sources
  reset-rate-limit <source> Reset rate limit for a specific source
  trigger-health-check     Manually trigger a health check
  api-logs <source> [hours] Show API call logs for a source
  cache-stats              Show cache statistics information
  diagnose                 Run full system diagnostics
  help                     Show this help message

Examples:
  $0 health
  $0 alerts true
  $0 rate-limits
  $0 reset-rate-limit polygon
  $0 trigger-health-check
  $0 api-logs yahoo_finance 1
  $0 diagnose

Environment Variables:
  MARKET_DATA_URL          Market Data service URL (default: http://localhost:3002/api/market-data)
  ANALYSIS_URL             Analysis service URL (default: http://localhost:3003)

EOF
}

# Main script logic
main() {
    local command="${1:-help}"
    shift || true

    case "$command" in
        health)
            cmd_health
            ;;
        alerts)
            cmd_alerts "$@"
            ;;
        rate-limits)
            cmd_rate_limits
            ;;
        reset-rate-limit)
            cmd_reset_rate_limit "$@"
            ;;
        trigger-health-check)
            cmd_trigger_health_check
            ;;
        api-logs)
            cmd_api_logs "$@"
            ;;
        cache-stats)
            cmd_cache_stats
            ;;
        diagnose)
            cmd_diagnose
            ;;
        help|--help|-h)
            cmd_help
            ;;
        *)
            print_error "Unknown command: $command"
            echo ""
            cmd_help
            exit 1
            ;;
    esac
}

main "$@"
