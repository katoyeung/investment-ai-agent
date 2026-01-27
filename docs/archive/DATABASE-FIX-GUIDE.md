# 🔧 Fix Database Connection - Complete Guide

## The Situation

- ✅ Your `.env` is configured to use `host.docker.internal`
- ✅ Services in the container are trying to connect via `host.docker.internal`
- ❌ Database is not running on your host machine yet
- ❌ Services crash because they can't connect to database

## What You Need to Do (ON YOUR HOST MACHINE)

### Step 1: Start Databases on Host

Run this command **on your host machine** (NOT in this container):

```bash
cd /path/to/investment-ai-agent

# Start only the databases
docker compose up -d postgres redis

# Or use the script
./START-DATABASES-HOST.sh
```

This will start:
- PostgreSQL on port 5432
- Redis on port 6379

### Step 2: Verify Databases Are Running

```bash
# Check containers are running
docker ps | grep -E "postgres|redis"

# You should see:
# investment-ai-postgres
# investment-ai-redis
```

### Step 3: Test Connection from Container

Once databases are running on your host, the containerized services will automatically be able to connect via `host.docker.internal`.

**In this container**, run:
```bash
./TEST-DB-CONNECTION.sh
```

### Step 4: Restart Services (if needed)

The services should auto-connect once the database is available. If they crashed, restart them:

```bash
# In the container
pkill -f "nest start"
bun run dev
```

---

## How host.docker.internal Works

```
┌─────────────────────────────────────────┐
│  Your Host Machine                      │
│                                         │
│  ┌─────────────────┐  ┌──────────────┐ │
│  │  Docker Desktop │  │  PostgreSQL  │ │
│  │                 │  │  (port 5432) │ │
│  │  ┌───────────┐  │  │              │ │
│  │  │ Container │◄─┼──┤  accessible │ │
│  │  │          │  │  │  via        │ │
│  │  │ Services │  │  │  localhost  │ │
│  │  │          │  │  │  :5432      │ │
│  │  └───────────┘  │  │              │ │
│  │                │  └──────────────┘ │
│  └────────────────┘                   │
│       ▲                                 │
│       │ connects via                    │
│       │ host.docker.internal            │
└───────┼─────────────────────────────────┘
        │
        │ host.docker.internal resolves to
        │ the host's IP address from inside
        │ the container
```

---

## Quick Test Commands

### On Your Host:
```bash
# Check if databases are running
docker ps | grep postgres

# Test PostgreSQL from host
docker exec -it investment-ai-postgres psql -U investment_user -d investment_ai -c "SELECT 1;"

# Check Redis
docker exec -it investment-ai-redis redis-cli ping
```

### In The Container:
```bash
# Test database connection
./TEST-DB-CONNECTION.sh

# Check if services can connect
curl http://localhost:3007/api/portfolios

# Run full test suite
node browser-test.js
```

---

## Troubleshooting

### Problem: host.docker.internal doesn't resolve

**Solution**: Your Docker setup may not support `host.docker.internal`. Try:

1. Use Docker Desktop (Mac/Windows)
2. Or add `--add-host=host.docker.internal:host-gateway` to docker run

### Problem: Database starts but services can't connect

**Solution**: Check firewall settings and ensure ports 5432 and 6379 are accessible.

### Problem: Services crash before database starts

**Solution**: Start databases first, then restart services.

---

## Architecture

```
Host Machine (Docker Desktop)
│
├── docker-compose.yml
│   ├── postgres (port 5432)  ← Runs on host
│   └── redis (port 6379)     ← Runs on host
│
└── Containerized Services
    ├── Dashboard (3000)        ← Runs in container
    ├── Market Data (3002)      ← Runs in container
    ├── Portfolio (3007)        ← Runs in container
    └── ...other services       ← Run in container
        │
        └── Connect to databases via host.docker.internal
```

---

## Expected Result After Fix

Once databases are running on host:

```
✅ All 15 tests pass
✅ All backend APIs respond
✅ Portfolio page shows actual data
✅ Ideas page displays AI suggestions
✅ Backtesting works
✅ Risk metrics display
✅ All features functional
```

---

## Summary

1. ✅ `.env` already configured for `host.docker.internal`
2. ⚠️  **You need to start databases on your host**: `docker compose up -d postgres redis`
3. ⚠️  Services will auto-connect once database is available
4. ⚠️  May need to restart services after database starts

**Run this on your host machine now:**
```bash
cd investment-ai-agent
docker compose up -d postgres redis
```

Then the containerized services will automatically connect! 🚀
