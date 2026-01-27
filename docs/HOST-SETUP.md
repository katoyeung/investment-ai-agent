# 🚀 Investment AI Agent - Quick Start Guide

## ⚠️ Important: Run on Your Host Machine

The services are currently running in a **containerized workspace** which you cannot access from your host browser. You need to run everything **directly on your host machine**.

---

## 📋 Quick Start (On Your Host Machine)

### Prerequisites Check
```bash
# Check if you have these installed:
docker --version
bun --version
```

If not, install them:
- **Docker Desktop**: https://www.docker.com/products/docker-desktop
- **Bun**: `curl -fsSL https://bun.sh/install | bash`

---

## 🎯 Option 1: Automated Setup (Recommended)

### 1. Copy project to your host (if not already there)
```bash
# The project should be at: /path/to/investment-ai-agent
cd investment-ai-agent
```

### 2. Run the setup script
```bash
chmod +x setup-databases.sh
./setup-databases.sh
```

### 3. Run all services
```bash
chmod +x start-on-host.sh
./start-on-host.sh
```

### 4. Open your browser
Navigate to: **http://localhost:3000**

---

## 🔧 Option 2: Manual Setup

### Step 1: Start Databases
```bash
cd investment-ai-agent

# Start PostgreSQL and Redis in Docker
docker compose up -d postgres redis

# Verify they're running
docker ps
```

You should see:
- `investment-ai-postgres` on port 5432
- `investment-ai-redis` on port 6379

### Step 2: Configure Environment
```bash
# Make sure .env uses localhost (not 127.0.1.1)
sed -i 's/127.0.1.1/localhost/g' .env
```

### Step 3: Install Dependencies
```bash
bun install
```

### Step 4: Setup Database
```bash
cd packages/database

# Generate Prisma client
bun run generate

# Run migrations
bun run migrate

# Optional: Add sample data
bun run seed

cd ../..
```

### Step 5: Start All Services
```bash
bun run dev
```

---

## 🌐 Accessing the Services

Once running, open your browser:

| Service | URL | Description |
|---------|-----|-------------|
| **Dashboard** | http://localhost:3000 | Main UI |
| Portfolio API | http://localhost:3007 | Portfolio management |
| Market Data | http://localhost:3002 | Real-time prices |
| Analysis | http://localhost:3003 | AI analysis |
| Backtesting | http://localhost:3005 | Strategy testing |
| Risk Engine | http://localhost:3004 | Risk metrics |
| Notification | http://localhost:3006 | Alerts |
| Data Ingestion | http://localhost:3001 | Data collection |

---

## 🛑 Stopping Services

### Stop services (Ctrl+C in terminal)
```bash
# Press Ctrl+C where services are running
```

### Stop databases
```bash
docker compose down
```

---

## 🧪 Testing Services

```bash
# Test each endpoint
curl http://localhost:3007/api/health
curl http://localhost:3000
```

---

## ❓ Troubleshooting

### Port already in use?
```bash
# Find what's using the port
lsof -i :3000

# Kill the process
kill -9 <PID>
```

### Database connection error?
```bash
# Check if databases are running
docker ps | grep postgres

# Restart databases
docker compose restart postgres redis
```

### Can't access from browser?
1. Make sure you're running services **on your host**, not in a container/VM
2. Check firewall settings
3. Verify services are running: `ps aux | grep nest`

---

## 📝 What's Already Done

✅ All TypeScript build errors fixed
✅ Prisma client generated
✅ Environment variables configured
✅ Database schema ready
✅ All services compiled successfully

---

## 🎯 You're Ready!

Just run these commands on your host:

```bash
cd investment-ai-agent
./setup-databases.sh
./start-on-host.sh
```

Then open http://localhost:3000 in your browser!
