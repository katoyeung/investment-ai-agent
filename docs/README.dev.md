# Investment AI Agent - Development Setup

## Quick Start

### Start All Services
```bash
cd /workspace/investment-ai-agent
./start-dev.sh
```

### Stop All Services
```bash
cd /workspace/investment-ai-agent
./stop-dev.sh
```

## Service Ports

| Service | Port | URL | Description |
|---------|------|-----|-------------|
| **Dashboard** | 3000 | http://localhost:3000 | Next.js frontend |
| **Market Data** | 3002 | http://localhost:3002/api | Real-time market data |
| **Portfolio** | 3007 | http://localhost:3007/api | Portfolio management |
| **Auth Service** | 3008 | http://localhost:3008/api | Authentication |

## Login Credentials

- **Email**: `dev@example.com`
- **Password**: `dev123`

## Environment Variables

All services use these environment variables (defined in `.env`):

```bash
# Services
NEXT_PUBLIC_AUTH_URL=http://localhost:3008/api
NEXT_PUBLIC_PORTFOLIO_API_URL=http://localhost:3007/api
NEXT_PUBLIC_MARKET_DATA_API_URL=http://localhost:3002/api
JWT_SECRET=investment-ai-jwt-secret-key-change-in-production-2024

# Database
DATABASE_URL=postgresql://investment_user:investment_password@localhost:15432/investment_ai
```

## Common Issues

### Port Already in Use

**Symptom**: Service won't start, shows "EADDRINUSE" error

**Solution**:
```bash
# Option 1: Stop all services
./stop-dev.sh

# Option 2: Kill specific port
fuser -k 3000/tcp  # Replace 3000 with the port number

# Option 3: Kill all node processes
killall -9 node
```

### Port Keeps Changing

**Symptom**: Dashboard moves from 3000 → 3001 → 3002...

**Solution**: Always use the startup script:
```bash
./start-dev.sh
```

The script ensures ports are properly cleared before starting services.

### Services Not Starting

**Check logs**:
```bash
tail -50 /tmp/market-data.log
tail -50 /tmp/portfolio.log
tail -50 /tmp/auth.log
tail -50 /tmp/dashboard.log
```

### 401 Unauthorized Errors

**Cause**: JWT token expired or missing

**Solution**: Log out and log back in, or open browser console:
```javascript
localStorage.clear();
location.reload();
```

## Development Workflow

1. **Start services**: `./start-dev.sh`
2. **Open dashboard**: http://localhost:3000
3. **Log in** with credentials above
4. **Make code changes** - services auto-reload
5. **Check logs** in `/tmp/` for errors

## Project Structure

```
investment-ai-agent/
├── apps/
│   ├── dashboard/          # Next.js frontend (port 3000)
│   ├── market-data/        # Market data service (port 3002)
│   ├── portfolio/          # Portfolio service (port 3007)
│   └── auth-service/       # Auth service (port 3008)
├── packages/
│   ├── database/           # Prisma schema & migrations
│   ├── connectors/         # Broker API adapters
│   └── shared/             # Shared types & utilities
├── .env                    # Environment variables
├── start-dev.sh            # Start all services
└── stop-dev.sh             # Stop all services
```

## Troubleshooting

### Can't Access Dashboard

1. Check if dashboard is running:
   ```bash
   ss -tlnp | grep :3000
   ```

2. If not running, restart:
   ```bash
   ./stop-dev.sh
   ./start-dev.sh
   ```

### API Calls Failing

1. Check service logs in `/tmp/`
2. Verify JWT_SECRET matches across all services
3. Check that `.env` files have correct API URLs

### Database Connection Issues

1. Check PostgreSQL is running:
   ```bash
   docker ps | grep postgres
   ```

2. Verify DATABASE_URL in `.env`

### Port Conflicts with Other Apps

If you have other apps using these ports, change the ports in:
1. `.env` file (change NEXT_PUBLIC_*_URL)
2. Service `main.ts` or `package.json` (change PORT)
3. Update `start-dev.sh` with new port numbers

## Getting Help

If you encounter issues:
1. Check service logs in `/tmp/`
2. Run `./stop-dev.sh` and `./start-dev.sh`
3. Check this README for common solutions
4. Review service-specific documentation
