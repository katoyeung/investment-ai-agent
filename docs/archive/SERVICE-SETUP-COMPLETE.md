# Service Setup Complete - Configuration Guide

## ✅ What Was Fixed

### 1. Database Connection Configuration
**File**: `/workspace/investment-ai-agent/.env`

Changed from:
```bash
DATABASE_URL=postgresql://postgres@127.0.1.1:5432/investment_ai
```

To:
```bash
DATABASE_URL=postgresql://investment_user:investment_password@host.docker.internal:15432/investment_ai
DATABASE_HOST=host.docker.internal
DATABASE_PORT=15432
REDIS_URL=redis://host.docker.internal:6379
```

### 2. Updated All Services to Use Root `.env`

Modified these files to load configuration from root `.env`:

- `/workspace/investment-ai-agent/apps/portfolio/src/app.module.ts`
- `/workspace/investment-ai-agent/apps/instrument-service/src/app.module.ts`
- `/workspace/investment-ai-agent/apps/data-ingestion/src/app.module.ts`
- `/workspace/investment-ai-agent/apps/auth-service/src/app.module.ts`

Changed:
```typescript
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ".env",  // Old: looked in local directory
}),
```

To:
```typescript
import { join } from "path";

ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: join(__dirname, "../../../.env"),  // New: uses root .env
}),
```

### 3. Fixed Cron Expression

**File**: `/workspace/investment-ai-agent/apps/portfolio/src/modules/broker-sync/broker-sync.scheduler.ts`

Added timezone to fix CronError:
```typescript
@Cron('0 */15 * * * *', { timeZone: 'UTC' })
```

## ✅ Current Configuration

### Database & Redis (Running on Host)
| Service | Host | Port | User | Password |
|---------|------|------|------|----------|
| PostgreSQL | host.docker.internal | 15432 | investment_user | investment_password |
| Redis | host.docker.internal | 6379 | - | None |

### Services (Running in Container)
| Service | Port | Status | Notes |
|---------|------|--------|-------|
| Dashboard | 3000 | ✅ Running | Frontend (Next.js) |
| Market Data | 3002 | ✅ Running | WebSocket gateway |
| Portfolio | 3007 | ✅ Running | **Database connected!** |
| Instrument Service | 3010 | ⚠️ Running on host | May be different instance |

## ✅ Verification

### Test Database Connection
```bash
cd /workspace/investment-ai-agent
node test-connections.js
```

Expected output:
```
✓ PostgreSQL - Connected (47ms)
✓ Redis - Connected (48ms)
✓ All services are reachable!
```

### Test Portfolio API
```bash
# Test endpoint (returns 401 - expected, auth required)
curl http://localhost:3007/api/portfolios

# Test unauthenticated endpoint
curl http://localhost:3007/api/brokers/available
# Returns: {"brokers":["binance","ibkr"]}
```

## 📋 Services Still To Start

All services use the same configuration now. To start them:

```bash
# From container, for each service:
cd /workspace/investment-ai-agent/apps/[service-name]
npm run build
npm run start

# Services to start:
- analysis (port 3003)
- backtesting (port 3005)
- data-ingestion (port 3001)
- notification (port 3006)
- risk-engine (port 3004)
- auth-service (port ?)
```

## 🔧 Troubleshooting

### If a service fails to connect to database:

1. **Verify database is running on host:**
   ```bash
   docker ps | grep postgres
   ```

2. **Verify port 15432 is accessible:**
   ```bash
   timeout 3 bash -c "cat < /dev/tcp/host.docker.internal/15432" && echo "OK"
   ```

3. **Check .env is loaded:**
   ```bash
   # In the service directory
   grep DATABASE_URL ../../../.env
   ```

### If port already in use:

```bash
# Find process using the port
lsof -i :[PORT]

# Kill it
pkill -f "[service-name].*dist/main"
```

## 📝 Architecture

```
┌─────────────────────────────────────────────┐
│  HOST Machine                                │
│                                              │
│  ┌─────────────────┐  ┌──────────────────┐ │
│  │  PostgreSQL     │  │  Redis           │ │
│  │  Port: 15432    │  │  Port: 6379      │ │
│  │  User: inv...   │  │                  │ │
│  │  Pass: inv...   │  │                  │ │
│  └────────▲────────┘  └──────▲───────────┘ │
│           │                 │              │
│           └─────────────────┘              │
│              host.docker.internal           │
└───────────────────┬─────────────────────────┘
                    │
        ┌───────────▼───────────────┐
        │  OrbStack Container       │
        │                           │
        │  All Services (3000-3010) │
        │  - Dashboard (3000)       │
        │  - Market Data (3002)     │
        │  - Portfolio (3007)       │
        │  - etc.                   │
        └───────────────────────────┘
```

## 🎯 Key Takeaways

1. **All services share ONE `.env` file** in the project root
2. **Use `host.docker.internal:15432`** for database (not 5432)
3. **Use `host.docker.internal:6379`** for Redis
4. **Services must be rebuilt** after app.module.ts changes
5. **Database credentials**: `investment_user:investment_password`

## ✅ Completed Tasks

- [x] Updated root .env with correct host.docker.internal configuration
- [x] Updated portfolio service to use root .env
- [x] Updated instrument-service to use root .env
- [x] Updated data-ingestion to use root .env
- [x] Updated auth-service to use root .env
- [x] Fixed Cron expression in portfolio service
- [x] Verified database connection works
- [x] Verified Redis connection works
- [x] Started portfolio service successfully
- [x] Tested portfolio API endpoints

**Status**: Portfolio service running and connected to database! 🚀
