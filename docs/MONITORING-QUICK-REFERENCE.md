# Monitoring & Observability - Quick Reference

## Health Check Endpoints

### Full Health Dashboard
```bash
curl http://localhost:3002/api/market-data/monitoring/health | jq '.'
```

**Response Structure:**
```json
{
  "timestamp": "2026-01-25T07:00:00.164Z",
  "sources": [
    {
      "source": "yahoo_finance",
      "status": "HEALTHY",  // HEALTHY | DEGRADED | DOWN
      "successRate": 95.5,
      "averageLatency": 245,
      "isRateLimited": false,
      "lastCheckAt": "2026-01-25T07:00:00.161Z",
      "lastSuccessAt": "2026-01-25T07:00:00.100Z",
      "lastFailureAt": null,
      "consecutiveFailures": 0
    }
  ],
  "summary": {
    "totalSources": 3,
    "healthy": 2,
    "degraded": 1,
    "down": 0,
    "activeAlerts": 0
  }
}
```

### Source-Specific Health
```bash
curl http://localhost:3002/api/market-data/monitoring/health/yahoo_finance | jq '.'
```

### Monitoring Statistics
```bash
curl http://localhost:3002/api/market-data/monitoring/stats | jq '.'
```

**Response:**
```json
{
  "uptime": 67671,        // Service uptime in milliseconds
  "sourcesMonitored": 2,
  "lastHealthCheck": "2026-01-25T07:00:00.164Z"
}
```

## Alert Endpoints

### Get Active Alerts
```bash
curl "http://localhost:3002/api/market-data/monitoring/alerts?activeOnly=true&limit=10" | jq '.'
```

### Get All Alerts (including resolved)
```bash
curl "http://localhost:3002/api/market-data/monitoring/alerts?limit=50" | jq '.alerts[] | {severity, message, createdAt, resolvedAt}'
```

## Rate Limit Endpoints

### All Source Rate Limits
```bash
curl http://localhost:3002/api/market-data/monitoring/rate-limits | jq '.[]'
```

**Response:**
```json
[
  {
    "source": "binance",
    "endpoint": "https://api.binance.com",
    "requestsPerMinute": 1200,
    "requestsLastMinute": 273,
    "requestsLastHour": 269073,
    "isRateLimited": false,
    "lastSuccessfulFetch": "2026-01-25T06:59:20.696Z"
  }
]
```

### Specific Source Rate Limit
```bash
curl http://localhost:3002/api/market-data/monitoring/rate-limits/polygon | jq '.'
```

### Reset Rate Limit
```bash
curl -X POST http://localhost:3002/api/market-data/sources/polygon/reset | jq '.'
```

## API Call Logs

### Get Recent Logs for Source
```bash
curl "http://localhost:3002/api/market-data/monitoring/logs/yahoo_finance?hours=1" | jq '.'
```

**Response:**
```json
{
  "source": "yahoo_finance",
  "period": "Last 1 hours",
  "statistics": {
    "totalCalls": 450,
    "successfulCalls": 428,
    "failedCalls": 22,
    "successRate": 95.11,
    "averageLatency": 245.5
  },
  "logs": [ ... ]  // Up to 50 most recent logs
}
```

## Manual Health Check Trigger

```bash
curl -X POST http://localhost:3002/api/market-data/monitoring/health/trigger | jq '.'
```

**Use when:**
- You want immediate health status update
- You've just fixed an issue and want to verify recovery
- Testing alert triggering

## Cache Management (Analysis Service)

### Get Cache Statistics
Available via service logs or programmatic access:
```javascript
{
  stats: {
    hits: 1250,
    misses: 450,
    totalRequests: 1700,
    hitRate: 73.53,  // Percentage
    entries: 85,
    tierStats: {
      REALTIME: { hits: 450, misses: 100, entries: 15 },
      SHORT: { hits: 500, misses: 150, entries: 35 },
      MEDIUM: { hits: 200, misses: 100, entries: 25 },
      LONG: { hits: 100, misses: 100, entries: 10 }
    }
  },
  sizeInfo: {
    totalEntries: 85,
    estimatedMemoryUsage: "85.00 KB"
  },
  warmSymbols: ["AAPL", "TSLA", "MSFT", "GOOGL"]  // Symbols with 3+ data types cached
}
```

## Health Status Reference

| Status | Criteria | Action |
|--------|----------|--------|
| **HEALTHY** | Success rate ≥90%, latency <5s, not rate limited | None required |
| **DEGRADED** | Success rate 50-90%, or latency 5-10s | Monitor closely, investigate if persists |
| **DOWN** | Success rate <50%, or rate limited, or latency >10s | Immediate investigation required |

## Alert Severity Reference

| Severity | Trigger Condition | Response Time |
|----------|-------------------|---------------|
| **CRITICAL** | 5+ consecutive failures, source DOWN | Immediate (<5 min) |
| **WARNING** | 3+ consecutive failures, source DEGRADED | Soon (<30 min) |
| **INFO** | Source recovered to HEALTHY | Review when convenient |

## Common Queries

### Check if a source is rate limited
```bash
curl http://localhost:3002/api/market-data/monitoring/rate-limits/polygon | jq '.isRateLimited'
```

### Get success rate for last hour
```bash
curl "http://localhost:3002/api/market-data/monitoring/logs/yahoo_finance?hours=1" | jq '.statistics.successRate'
```

### Get average latency
```bash
curl "http://localhost:3002/api/market-data/monitoring/logs/yahoo_finance?hours=1" | jq '.statistics.averageLatency'
```

### Count active alerts
```bash
curl "http://localhost:3002/api/market-data/monitoring/alerts?activeOnly=true" | jq '.count'
```

## Troubleshooting Quick Guide

### High Error Rate
1. Check source health status
2. Review recent API logs
3. Verify rate limits not exceeded
4. Check API credentials
5. Review error escalation logs

### Source Showing as DOWN
1. Verify API is accessible from server
2. Check API credentials haven't expired
3. Look for rate limit errors
4. Review consecutive failure count
5. Wait for circuit breaker cooldown (1 min)

### No Alerts Triggering
1. Check alert rules in database
2. Verify rules are enabled
3. Confirm thresholds are appropriate
4. Check if alerts are being auto-resolved

### High Latency
1. Check if rate limited (queues cause delays)
2. Review API response times in logs
3. Check network connectivity
4. Verify API provider isn't experiencing issues

## Monitoring Dashboard Quick Check

```bash
# One-liner to check system health
curl -s http://localhost:3002/api/market-data/monitoring/health | jq '{
  status: if .summary.down == 0 and .summary.degraded == 0 then "HEALTHY" else "ISSUES" end,
  sources: .summary,
  timestamp: .timestamp
}'
```

**Expected healthy output:**
```json
{
  "status": "HEALTHY",
  "sources": {
    "totalSources": 3,
    "healthy": 3,
    "degraded": 0,
    "down": 0,
    "activeAlerts": 0
  },
  "timestamp": "2026-01-25T07:00:00.164Z"
}
```

## Service Status

### Market Data Service (3002)
- Health Check: `GET /api/market-data/health`
- Monitoring: `GET /api/market-data/monitoring/*`
- Status: ✅ Running

### Analysis Service (3003)
- Health Check: `GET /health` (if configured)
- Cache: Integrated in EnhancedDataCollectorService
- Status: ✅ Running

## Log Locations

**Market Data Service:**
- Service logs: Check stdout/stderr or configured log file
- API call logs: Database table `api_call_log`
- Alert history: Database table `alert_history`

**Analysis Service:**
- Service logs: Check stdout/stderr or configured log file
- Cache stats: Available via service methods
- Error escalation: Database table `api_call_log`
