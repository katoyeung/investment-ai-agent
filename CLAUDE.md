# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Investment AI Agent is a **microservices-based investment management platform** that uses AI to generate investment ideas, manage portfolios, and provide real-time market data. The system is designed for **deterministic, reproducible analysis** using multiple LLM providers and aggregated market data.

**Key Characteristics:**
- **Bun** as package manager and runtime (not npm)
- Monorepo with Bun workspaces and Turborepo
- 9 microservices (market-data, analysis, portfolio, auth, dashboard, etc.)
- TimescaleDB for time-series financial data
- Deterministic AI analysis with response caching
- Real-time WebSocket streaming
- Multi-broker portfolio integration

---

## Development Commands

### Starting & Stopping Services

**ALWAYS use the startup script** - it manages port conflicts and proper service ordering:
```bash
# Start all services in correct order
./start-dev.sh

# Stop all services
./stop-dev.sh
# OR: killall node
```

**Individual Services** (only if needed for debugging):
```bash
cd apps/<service-name>
bun run dev     # Development with hot-reload
bun run build   # Production build
bun run start:prod  # Run production build
```

### Database Operations

```bash
# Generate Prisma client
bun run db:generate

# Run migrations
bun run db:migrate

# Seed database with test data
bun run db:seed

# Reset database (WARNING: destroys data)
cd packages/database && bunx prisma migrate reset
```

### Build & Test

```bash
# Build all packages/services (uses Turbo for caching)
bun run build

# Run tests
bun run test

# Lint all code
bun run lint

# Format code
bun run format
```

### Docker (Database & Infrastructure)

```bash
# Start TimescaleDB, Redis, and other infrastructure
docker compose up -d

# View logs
docker compose logs -f

# Stop infrastructure
docker compose down
```

---

## Service Architecture & Ports

| Service | Port | Purpose | Start Order |
|---------|------|---------|-------------|
| market-data | 3002 | Real-time data aggregation & WebSocket streaming | 1st |
| analysis | 3003 | AI-powered investment idea generation | 2nd |
| portfolio | 3007 | Portfolio management & broker sync | 3rd |
| auth-service | 3008 | JWT authentication | 4th |
| dashboard | 3000 | Next.js frontend | 5th |

**Other Services** (not in startup script):
- data-ingestion (3001): External data collection
- risk-engine (3004): Risk calculations
- backtesting (3005): Strategy validation
- notification (3006): Alert system
- instrument-service (3009): Instrument reference data

**Service Communication:**
- Services communicate via REST APIs
- Real-time data via WebSocket connections
- Shared types in `packages/shared/`
- Database access via Prisma client

---

## Environment Variables

Core variables (defined in `.env` at root):
```bash
# Database
DATABASE_URL="postgresql://investment_user:investment_password@localhost:15432/investment_ai"

# Redis
REDIS_URL="redis://localhost:6379"

# Authentication
JWT_SECRET="investment-ai-jwt-secret-key-change-in-production-2024"

# Service URLs (for inter-service communication)
NEXT_PUBLIC_AUTH_URL=http://localhost:3008/api
NEXT_PUBLIC_PORTFOLIO_API_URL=http://localhost:3007/api
NEXT_PUBLIC_MARKET_DATA_API_URL=http://localhost:3002/api
```

**Never commit `.env` files** - use `.env.example` as template.

---

## Deterministic AI Analysis System

**Critical Architecture Decision:** The system implements **deterministic AI analysis** to ensure reproducible results:

1. **Temperature = 0**: All LLM calls use `temperature: 0` for zero randomness
2. **Response Caching**: 5-minute cache on LLM responses - same data = cached result
3. **Single Method**: Only "Enhanced LLM" (5 data sources) is used for LLM/HYBRID analysis
4. **Cache Key**: Deterministic hash of symbol + market data + portfolio context

**Why this matters:**
- Same symbol + same data = identical analysis results
- Enables reliable backtesting
- Reduces LLM API costs
- Prevents opposite signals for same market conditions

**Implementation:** `apps/analysis/src/modules/idea-agent/idea-agent.service.ts`
- Lines 23-25: Cache initialization
- Lines 34-117: Cache helper methods
- Line 1268: `temperature: 0`
- Lines 1312-1318: Cache check before LLM call
- Lines 1538-1547: Cache result after LLM call

**Testing determinism:**
```bash
# Run scans twice within 5 minutes - results should be identical
curl -X POST http://localhost:3003/api/ideas/scan \
  -H "Content-Type: application/json" \
  -d '{"symbols":["AAPL"],"analysisType":"LLM"}'
```

---

## Database Schema (TimescaleDB)

**Key Tables:**

**Time-Series Data (Hypertables):**
- `instruments`: Master list of tradable assets
- `quotes`: Tick-level real-time quotes (multi-source)
- `bars_1m`, `bars_5m`, `bars_1h`, etc.: OHLCV aggregated bars
- `order_book`: L2 market depth
- `trades`: Tick-by-tick trade history

**Application Data:**
- `users`, `portfolios`, `positions`: Portfolio management
- `investment_ideas`: AI-generated ideas with approval workflow
- `llm_providers`: Multiple LLM provider configuration
- `brokers`, `broker_credentials`: Broker integration

**Schema file:** `packages/database/prisma/schema.prisma`

**Migrations:** `packages/database/prisma/migrations/`

---

## Multi-Source Market Data Platform

**Data Sources:**
- Binance (crypto)
- Yahoo Finance (stocks, ETFs)
- Polygon.io (US stocks)
- SEC (institutional holdings)
- Future sources planned

**Data Flow:**
1. **Source Adapters** normalize to common schema
2. **Quality Scoring** validates data (latency, completeness)
3. **Aggregation** selects best price from multiple sources
4. **Caching** reduces API calls and improves consistency
5. **WebSocket** streams real-time updates to clients

**Implementation:** `apps/market-data/src/modules/market-data/`
- `market-data.service.ts`: Main aggregation logic
- `connectors/`: Source-specific adapters
- `data-aggregation.service.ts`: Multi-source comparison

---

## Portfolio & Broker Integration

**Multi-Portfolio System:**
- Each user can have multiple portfolios
- Role-based permissions (OWNER, VIEWER, TRADER)
- Broker sync for automated position tracking

**Supported Brokers:**
- Binance (crypto spot & futures)
- More planned (IBKR, TD Ameritrade, etc.)

**Implementation:** `apps/portfolio/src/modules/portfolio/`
- `portfolio.service.ts`: Core portfolio logic
- `broker-sync/`: Broker-specific adapters

---

## Testing

**Unit Tests:**
```bash
# Test specific service
cd apps/<service>
bun test

# Test with coverage
bun test -- --coverage

# Watch mode
bun test -- --watch
```

**Integration Tests:**
```bash
# Service connection tests
./scripts/test-services.sh

# Database connection tests
./scripts/TEST-DB-CONNECTION.sh
```

**Manual Testing:**
```bash
# Trigger idea scan
curl -X POST http://localhost:3003/api/ideas/scan \
  -H "Content-Type: application/json" \
  -d '{"analysisType": "LLM", "async": true}'

# Check portfolio risk
curl http://localhost:3003/api/risk-analysis/summary/<portfolio-id>

# Get real-time quotes
curl http://localhost:3002/api/quotes/BTCUSDT
```

---

## Common Issues & Solutions

### Port Already in Use
```bash
# Use the startup script - it handles port cleanup
./start-dev.sh

# Or kill specific port
fuser -k 3000/tcp
```

### Services Not Starting
1. Check logs: `tail -50 /tmp/<service>.log`
2. Verify DATABASE_URL is correct
3. Ensure TimescaleDB is running: `docker ps | grep postgres`
4. Check port conflicts

### 401 Unauthorized Errors
- JWT token expired - log out and log back in
- Or clear localStorage in browser

### Bun Command Not Found
- Ensure bun is installed: `curl -fsSL https://bun.sh/install | bash`
- If bun is not available in your shell, use the full path or install it

### Database Connection Issues
```bash
# Check TimescaleDB is running
docker ps | grep postgres

# Restart database
docker compose restart postgres

# Test connection
psql $DATABASE_URL -c "SELECT 1"
```

---

## Key Files & Locations

**Configuration:**
- `turbo.json`: Build pipeline configuration
- `package.json`: Root workspace config
- `.env`: Environment variables (not in git)
- `docker-compose.yml`: Infrastructure services

**Shared Code:**
- `packages/database/`: Prisma schema & client
- `packages/shared/`: Shared TypeScript types
- `packages/connectors/`: Broker API adapters

**Services:**
- `apps/analysis/`: AI investment idea generation
- `apps/market-data/`: Real-time data aggregation
- `apps/portfolio/`: Portfolio management
- `apps/dashboard/`: Next.js frontend
- `apps/auth-service/`: JWT authentication

**Documentation:**
- `docs/README.md`: Main documentation index
- `docs/README.dev.md`: Development setup
- `docs/QUICK-REFERENCE.md`: API quick reference
- `docs/DETERMINISTIC-ANALYSIS-SYSTEM.md`: AI architecture
- `docs/ENTERPRISE-MARKET-DATA-PLATFORM.md`: Data architecture

**Scripts:**
- `scripts/start-dev.sh`: Start all services
- `scripts/stop-dev.sh`: Stop all services
- `scripts/test-services.sh`: Test service connections

---

## Development Workflow

1. **Start services:** `./start-dev.sh`
2. **Open dashboard:** http://localhost:3000
3. **Log in:** dev@example.com / dev123
4. **Make changes** - services auto-reload on file save
5. **Check logs:** `tail -f /tmp/<service>.log`

**Adding a New Feature:**
1. Update schema in `packages/database/prisma/schema.prisma`
2. Run migration: `bun run db:migrate`
3. Update shared types in `packages/shared/`
4. Implement in relevant service(s)
5. Test API endpoints
6. Update dashboard UI if needed

**Debugging Tips:**
- Service logs in `/tmp/<service>.log`
- Use `nest start --debug` for Node debugger
- Database queries: Enable Prisma logging in `prisma.service.ts`
- WebSocket issues: Check browser console for connection errors

---

## Production Deployment

**Key Differences from Development:**
1. Use `docker-compose.prod.yml` with Traefik reverse proxy
2. Set `NODE_ENV=production`
3. Use strong JWT_SECRET
4. Enable HTTPS/TLS
5. Configure proper database backups
6. Set up monitoring & alerting

**Production Build:**
```bash
bun run build
bun run start:prod
```

---

## Code Conventions

- **TypeScript strict mode** - all code must be fully typed
- **NestJS** for backend services - use dependency injection
- **Prisma** for database access - type-safe queries
- **Async/await** - no callbacks, proper error handling
- **RESTful APIs** - standard HTTP verbs and status codes
- **WebSocket** for real-time data - use Gateways for Socket.io
- **Environment variables** - never hardcode secrets
- **Git commits** - conventional commits format (feat:, fix:, docs:, etc.)

---

## Important Notes

1. **Determinism is Critical**: Any changes to AI analysis logic MUST maintain temperature=0 and caching behavior
2. **Database Schema Changes**: Always create migrations, never modify schema directly
3. **Port Management**: Always use `start-dev.sh` to avoid port conflicts
4. **Multi-Source Data**: When adding new data sources, follow the connector pattern in `apps/market-data/src/modules/market-data/connectors/`
5. **Testing**: The codebase has limited automated tests - manual testing is currently expected
6. **Broker Integration**: Credentials are encrypted in database - never log or expose API keys

---

## Getting Help

- Check service logs in `/tmp/`
- Review documentation in `docs/`
- Check existing issues/pull requests
- Run `./scripts/test-services.sh` to verify setup

**Login Credentials for Dev:**
- Email: dev@example.com
- Password: dev123
