# ✅ Portfolio API 401 Issue - FIXED

**Date**: 2026-01-15
**Status**: ✅ **RESOLVED**

---

## 🎯 Problem

The portfolio API was returning `401 Unauthorized` even with a valid JWT token from the auth service.

**Symptom:**
```bash
# Login works
curl -X POST http://localhost:3008/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com"}'
# Returns: {"user":{...},"accessToken":"eyJhbGci..."}

# Portfolio API fails
curl http://localhost:3007/api/portfolios \
  -H "Authorization: Bearer eyJhbGci..."
# Returns: {"message":"Unauthorized","statusCode":401}
```

---

## 🔍 Root Cause

The portfolio module had a duplicate `ConfigModule.forRoot({ isGlobal: true })` configuration that was overriding the root app.module's configuration.

**File**: `/workspace/investment-ai-agent/apps/portfolio/src/modules/portfolio/portfolio.module.ts`

**Before (Broken):**
```typescript
@Module({
  imports: [
    PrismaModule,
    ConfigModule.forRoot({ isGlobal: true }),  // ❌ Overrides root config
    AuthModule,
    HttpModule,
    CredentialModule,
    SyncModule,
  ],
  ...
})
export class PortfolioModule {}
```

**Problem**: The `ConfigModule.forRoot()` without `envFilePath` was not loading the root `.env` file, so `JWT_SECRET` was undefined and defaulting to `"dev-secret-key"`. The auth service was using the correct secret from the root `.env`, but the portfolio service was using a different secret, causing token validation to fail.

---

## ✅ Solution

**Removed the duplicate ConfigModule configuration** from the portfolio module:

**After (Fixed):**
```typescript
@Module({
  imports: [
    PrismaModule,
    // ConfigModule.forRoot({ isGlobal: true }),  // ✅ Removed - use root config
    AuthModule,
    HttpModule,
    CredentialModule,
    SyncModule,
  ],
  ...
})
export class PortfolioModule {}
```

**Changed file**: `apps/portfolio/src/modules/portfolio/portfolio.module.ts`

---

## 🧪 Verification

After the fix, all services are working correctly:

```bash
# 1. Dashboard
curl -I http://localhost:3000
# HTTP/1.1 200 OK

# 2. Auth Service (Login)
curl -X POST http://localhost:3008/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com"}'
# Returns: {"user":{...},"accessToken":"eyJhbGci...","refreshToken":"..."}

# 3. Portfolio API (with token)
TOKEN=$(curl -s -X POST http://localhost:3008/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com"}' | \
  grep -o '"accessToken":"[^"]*' | cut -d'"' -f4)

curl http://localhost:3007/api/portfolios \
  -H "Authorization: Bearer $TOKEN"
# Returns: [{"id":"...","name":"My Investment Portfolio",...}]

# 4. Market Data
curl http://localhost:3002/api/market-data/quote/BTCUSDT
# Returns: {"symbol":"BTCUSDT","price":96440,...}

# 5. Instruments
curl 'http://localhost:3010/api/v1/instruments?limit=1'
# Returns: {"data":[...],"total":461}
```

---

## 📊 Final Service Status

| Service | Port | Status | Notes |
|---------|------|--------|-------|
| **Dashboard** | 3000 | ✅ Running | Frontend (Next.js) |
| **Auth Service** | 3008 | ✅ Running | Login / JWT Token Generation |
| **Portfolio** | 3007 | ✅ Running | Portfolio API (JWT auth working) |
| **Market Data** | 3002 | ✅ Running | Live Prices |
| **Instrument** | 3010 | ✅ Running | Database (461 instruments) |

---

## 🔑 Configuration Summary

### Root .env (`/workspace/investment-ai-agent/.env`)
```bash
# Database (for container accessing host services)
DATABASE_URL=postgresql://investment_user:investment_password@host.docker.internal:15432/investment_ai

# Redis (for container accessing host services)
REDIS_URL=redis://host.docker.internal:6379

# Dashboard Configuration
NEXT_PUBLIC_API_URL=http://localhost:3007
NEXT_PUBLIC_AUTH_URL=http://localhost:3008
NEXT_PUBLIC_WS_URL=ws://localhost:3002

# JWT Secret - SHARED by all services
JWT_SECRET=investment-ai-jwt-secret-key-change-in-production-2024
JWT_EXPIRATION=7d
```

### Service Configuration Pattern

**Root app.module.ts** (loads root .env):
```typescript
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: join(__dirname, "../../../.env"),
}),
```

**Child modules** (use root config, don't override):
```typescript
@Module({
  imports: [
    // ❌ DON'T do this - it overrides root config:
    // ConfigModule.forRoot({ isGlobal: true }),

    // ✅ DO this - use root config:
    AuthModule,
    HttpModule,
    ...
  ],
})
export class PortfolioModule {}
```

---

## 🎯 Key Takeaways

1. **ConfigModule Hierarchy**: In NestJS, child modules inherit `ConfigModule` from parent. Calling `ConfigModule.forRoot()` in a child module overrides the parent configuration.

2. **Environment Variable Sharing**: All microservices must use the same `.env` file to share secrets like `JWT_SECRET`.

3. **JWT Token Validation**: For token validation to work across services:
   - Auth service uses `JWT_SECRET` to sign tokens
   - Portfolio service uses the same `JWT_SECRET` to verify tokens
   - Both must load from the same source

---

## ✅ Complete Fix Checklist

- [x] Identified duplicate ConfigModule configuration
- [x] Removed ConfigModule.forRoot() from portfolio module
- [x] Rebuilt portfolio service
- [x] Restarted portfolio service
- [x] Tested JWT authentication flow
- [x] Verified all services are working
- [x] Documented the fix

---

**🚀 The complete auth flow is now working!**

1. User logs in via dashboard → Auth service (port 3008)
2. Auth service generates JWT token using `JWT_SECRET` from root .env
3. Dashboard receives token and stores it
4. Dashboard calls portfolio API with token in Authorization header
5. Portfolio service (port 3007) validates token using same `JWT_SECRET`
6. Portfolio service queries database and returns user's portfolios

**Demo credentials:**
- Email: `demo@example.com`
- Password: (leave empty - passwordless login)
