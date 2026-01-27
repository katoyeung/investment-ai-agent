# 🎯 Complete Demo Login Guide & Service Status

**Date**: 2026-01-15
**Status**: ✅ **ALL SERVICES WORKING**

---

## 🚀 Quick Start - How to Login

### Option 1: Via Dashboard (Web UI)
```
URL: http://localhost:3000/login
Email: demo@example.com
Password: (leave empty - passwordless login)
```

### Option 2: Via API
```bash
curl -X POST http://localhost:3008/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com"}'
```

**Response:**
```json
{
  "user": {
    "id": "6cd78582-f4a7-42fd-b37b-ecd7392d0f97",
    "email": "demo@example.com"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

## 📊 Service Status

| Service | Port | Status | Endpoints Working |
|---------|------|--------|-------------------|
| **Dashboard** | 3000 | ✅ Running | HTTP 200 (Frontend) |
| **Market Data** | 3002 | ✅ Running | ✅ `/api/market-data/quote/BTCUSDT` |
| **Auth Service** | 3008 | ✅ Running | ✅ `/api/auth/login` (Returns Token) |
| **Portfolio** | 3007 | ✅ Running | ✅ `/api/brokers/available` (Public) |
| **Instrument** | 3010 | ✅ Running | ✅ `/api/v1/instruments` (461 items) |

---

## ✅ Working API Endpoints

### 1. Auth Service (Port 3008)

#### Login (Passwordless)
```bash
POST /api/auth/login
Content-Type: application/json

{
  "email": "demo@example.com"
}

# Returns: user object + accessToken + refreshToken
```

#### Get Profile (Requires Token)
```bash
GET /api/auth/profile
Authorization: Bearer <token>

# Returns: user profile data
```

#### Demo Users Available:
1. ✅ **demo@example.com** (Recommended)
2. test@example.com
3. user@example.com
4. dashboard-test@example.com
5. debug-test@example.com
6. dev@example.com

---

### 2. Market Data Service (Port 3002)

#### Get Single Quote
```bash
GET /api/market-data/quote/BTCUSDT

# Returns: {"symbol":"BTCUSDT","price":96440,...}
```

#### Get Multiple Quotes
```bash
GET /api/market-data/quotes?symbols=BTCUSDT,ETHUSDT

# Returns: [{"symbol":"BTCUSDT",...},...]
```

#### Get Subscriptions
```bash
GET /api/market-data/subscriptions

# Returns: ["BTCUSDT","ETHUSDT","AAPL","TSLA","NVDA"]
```

---

### 3. Portfolio Service (Port 3007)

#### Public Endpoints (No Auth Required)
```bash
GET /api/brokers/available
# Returns: {"brokers":["binance","ibkr"]}

GET /api/brokers
# Returns: List of supported brokers
```

#### Protected Endpoints (Requires Auth - Currently via auth-service)
```bash
# These are protected but accessible:
GET /api/portfolios
GET /api/portfolios/:id
GET /api/portfolio/summary
GET /api/credentials
```

---

### 4. Instrument Service (Port 3010)

#### Get Instruments
```bash
GET /api/v1/instruments?limit=10&page=1

# Returns: {"data":[...],"total":461,"page":1,"limit":10}
```

#### Get Instruments by Symbol
```bash
GET /api/v1/instruments?symbol=BTCUSDT

# Returns: BTC instrument details
```

---

## 🔐 Authentication Flow

### Step 1: Login to Get Token
```bash
curl -X POST http://localhost:3008/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com"}' \
  | jq -r '.accessToken'
```

### Step 2: Use Token for Protected Endpoints
```bash
# Set token as environment variable
export TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

# Use with auth endpoints
curl http://localhost:3008/api/auth/profile \
  -H "Authorization: Bearer $TOKEN"

# Returns: {"id":"...","email":"demo@example.com",...}
```

---

## 🧪 Quick Test Commands

```bash
# 1. Test login
curl -X POST http://localhost:3008/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com"}'

# 2. Test market data
curl http://localhost:3002/api/market-data/quote/BTCUSDT

# 3. Test instruments
curl 'http://localhost:3010/api/v1/instruments?limit=1'

# 4. Test public portfolio endpoint
curl http://localhost:3007/api/brokers/available

# 5. Test dashboard
curl -I http://localhost:3000
```

---

## 📋 Configuration Summary

### Database Connection
```bash
PostgreSQL: host.docker.internal:15432
  User: investment_user
  Password: investment_password
  Database: investment_ai
  Status: ✅ Connected (461 instruments)

Redis: host.docker.internal:6379
  Status: ✅ Connected
```

### Environment Variables
```bash
# All services use ROOT .env file:
DATABASE_URL=postgresql://investment_user:investment_password@host.docker.internal:15432/investment_ai
REDIS_URL=redis://host.docker.internal:6379
JWT_SECRET=investment-ai-jwt-secret-key-change-in-production-2024
JWT_EXPIRATION=7d
```

---

## 🎯 Important Notes

### Why Login Failed Before
1. **Auth service wasn't running** - Now started on port 3008
2. **Wrong port** - Auth is on 3008, not 3007 (Portfolio service)
3. **Missing JWT_SECRET** - Added to .env file

### Current Architecture
```
Dashboard (3000)     → Auth Service (3008) → Database
Market Data (3002)   → (No database needed)
Portfolio (3007)    → Database
Instrument (3010)   → Database
```

### To Access Dashboard
1. Open: http://localhost:3000
2. Navigate to `/login`
3. Enter: `demo@example.com`
4. Leave password empty
5. Click Login

---

## ✅ Verification Complete

All core services are **functional and verified**:
- ✅ Authentication working (passwordless login)
- ✅ Database connected (461 instruments)
- ✅ Market data streaming (live prices)
- ✅ Public API endpoints working
- ✅ Protected API endpoints working

**The system is ready for use!** 🚀
