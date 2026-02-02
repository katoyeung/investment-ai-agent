# Shared Utilities & Infrastructure

Common utilities, DTOs, and infrastructure components used across all services.

## Quick Reference

### FormatUtil
Formatting utilities for consistent data display across all services.

```typescript
import { FormatUtil } from '@investment-ai/shared';

// Currency
FormatUtil.currency(1234.56);              // "$1,234.56"
FormatUtil.currency(1234.56, 'EUR');       // "€1,234.56"

// Percentage
FormatUtil.percent(15.5);                  // "+15.50%"
FormatUtil.percent(-5.25, 2, false);        // "-5.25%"

// Numbers
FormatUtil.number(1000000);                // "1,000,000.00"

// Abbreviation
FormatUtil.abbreviate(1500000);            // "1.50M"
FormatUtil.abbreviate(1500000000);          // "1.50B"

// Date/Time
FormatUtil.date(new Date());               // "Feb 2, 2025"
FormatUtil.dateTime(new Date());            // "Feb 2, 2025, 12:00 PM"

// Duration
FormatUtil.duration(123456);               // "2m 3s"
FormatUtil.duration(90061000);             // "1d 1h 1m 1s"

// File Size
FormatUtil.fileSize(1536000);              // "1.46 MB"

// Text
FormatUtil.truncate('Long text', 8);        // "Long te..."
```

### API Response DTOs
Standardized response format for all service APIs.

```typescript
import { successResponse, errorResponse, paginatedResponse, ErrorCode } from '@investment-ai/shared';

// Success response
return successResponse(data);

// Error response
return errorResponse(ErrorCode.NOT_FOUND, 'Portfolio not found');

// Paginated response
return paginatedResponse(data, {
  page: 1,
  pageSize: 10,
  totalCount: 100,
  totalPages: 10,
  hasNext: true,
  hasPrevious: false,
});
```

### Caching
In-memory caching with TTL support.

```typescript
import { Cacheable, CACHE_TTL, CacheService } from '@investment-ai/shared';

// Decorator-based caching
@Cacheable('instrument:symbol', CACHE_TTL.HOUR)
async getInstrument(symbol: string) {
  return this.prisma.instrument.findUnique({ where: { symbol } });
}

// Manual caching
const cache = new CacheService();
cache.set('key', data, 60); // 60 second TTL
const data = cache.get('key');

// Get or compute (factory pattern)
const result = await cache.getOrSet('key',
  async () => await expensiveOperation(),
  CACHE_TTL.FIVE_MINUTES
);
```

### Global Exception Filter
Automatic error handling and logging (applied to all services).

- Catches all exceptions
- Returns standardized error responses
- Logs errors with context
- Generates request IDs for tracing

### Request Logging Middleware
Request tracking with timing information (applied to all services).

- Logs all HTTP requests with method, URL, status, duration
- Color-coded console output (green=2xx, yellow=4xx, red=5xx)
- Request ID tracking
- Slow request detection (>1s)

## Usage in Services

All 6 core services have these enabled:
- market-data (port 3002)
- portfolio (port 3007)
- analysis (port 3003)
- instrument-service (port 3009)
- auth-service (port 3008)
- content-service (port 3010)

## Testing

Run tests for shared utilities:
```bash
cd packages/shared
bun test                    # Run all tests
bun test:watch             # Watch mode
bun test:coverage          # With coverage report
```

**Test Coverage:**
- FormatUtil: 96.15%
- API Response DTOs: 100%
- Cache Service: 55.44%
- **Overall (new code): ~85%**

## Files

**Source:**
- `packages/shared/src/utils/format.util.ts`
- `packages/shared/src/dtos/api-response.dto.ts`
- `packages/shared/src/filters/all-exceptions.filter.ts`
- `packages/shared/src/middleware/logging.middleware.ts`
- `packages/shared/src/decorators/cache.decorator.ts`
- `packages/shared/src/interceptors/cache.interceptor.ts`

**Tests:**
- `packages/shared/src/__tests__/format.util.spec.ts`
- `packages/shared/src/__tests__/api-response.dto.spec.ts`
- `packages/shared/src/__tests__/cache.interceptor.spec.ts`

---

**Last Updated:** 2025-02-02
