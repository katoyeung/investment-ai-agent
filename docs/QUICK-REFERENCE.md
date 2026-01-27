# Enhanced Idea Scanning - Quick Reference Card

## 🚀 Quick Start (5 Minutes)

### 1. Start Service
```bash
cd apps/analysis && npm run start:dev
```

### 2. Trigger Idea Scan
```bash
# Quick scan (technical)
curl -X POST http://localhost:3001/ideas/scan -H "Content-Type: application/json" -d '{}'

# Full AI analysis (recommended)
curl -X POST http://localhost:3001/ideas/scan \
  -H "Content-Type: application/json" \
  -d '{"analysisType": "LLM", "async": true}'
```

### 3. View Ideas
```bash
curl http://localhost:3001/ideas/pending
```

---

## 📊 Most Useful Commands

### Trigger Scans
```bash
# Scan with portfolio context
curl -X POST http://localhost:3001/ideas/scan \
  -H "Content-Type: application/json" \
  -d '{"portfolioId": "portfolio-id", "analysisType": "HYBRID", "async": true}'

# Check scan progress
curl http://localhost:3001/ideas/job/{job-id}
```

### Get Ideas
```bash
# Get pending ideas
curl http://localhost:3001/ideas/pending

# Approve idea
curl -X POST http://localhost:3001/ideas/{idea-id}/action \
  -H "Content-Type: application/json" \
  -d '{"action": "approve", "reason": "Good setup"}'

# Reject idea
curl -X POST http://localhost:3001/ideas/{idea-id}/action \
  -H "Content-Type: application/json" \
  -d '{"action": "reject", "reason": "Too risky"}'
```

### Risk Analysis
```bash
# Full portfolio risk (most comprehensive)
curl http://localhost:3001/risk-analysis/summary/{portfolio-id}

# Concentration risk
curl http://localhost:3001/risk-analysis/concentration/{portfolio-id}

# Value at Risk (95% confidence)
curl http://localhost:3001/risk-analysis/var/{portfolio-id}?confidence=0.95

# Diversification score
curl http://localhost:3001/risk-analysis/correlation/{portfolio-id}
```

### Market Data
```bash
# Crypto fund flows
curl http://localhost:3001/market-data/fund-flow/BTCUSDT?assetType=CRYPTO

# Stock analyst ratings
curl http://localhost:3001/market-data/analyst-ratings/AAPL

# Institutional holdings
curl http://localhost:3001/market-data/institutional/AAPL
```

---

## 🎯 Analysis Types

| Type | Speed | LLM | Best For |
|------|-------|-----|----------|
| `TECHNICAL` | Fast | ❌ | Trend following, momentum |
| `LLM` | Slow | ✅ | Complex analysis, nuance |
| `HYBRID` | Medium | ✅ | Production use (recommended) |

---

## 📈 Risk Metrics Guide

### Good Levels (Green)
- Herfindahl Index: < 1500
- Diversification Score: > 70
- VaR (95%): < 2%
- Top Position: < 20%

### Warning Levels (Yellow)
- Herfindahl Index: 1500-4000
- Diversification Score: 40-70
- VaR (95%): 2-5%
- Top Position: 20-40%

### Critical Levels (Red)
- Herfindahl Index: > 4000
- Diversification Score: < 40
- VaR (95%): > 5%
- Top Position: > 40%

---

## 🔧 Configuration

### Enable Idea Tracking for Portfolio
```sql
UPDATE portfolios
SET idea_tracking_enabled = true,
    analysis_type = 'HYBRID'
WHERE id = 'your-portfolio-id';
```

### Check LLM Providers
```sql
SELECT name, type, is_active
FROM llm_providers
WHERE is_active = true;
```

---

## 🐛 Common Issues

| Issue | Solution |
|-------|----------|
| No ideas generated | Try `TECHNICAL` analysis type |
| All HOLD recommendations | Normal - market unclear |
| High risk score | Reduce largest positions |
| LLM errors | Check API key in database |

---

## 📱 Dashboard Routes (if using)

| Route | Purpose |
|-------|---------|
| `/ideas` | View and manage ideas |
| `/risk` | Portfolio risk analysis |
| `/portfolio` | Manage portfolios |
| `/settings` | Configure analysis |

---

## ⚡ Pro Tips

1. **Use HYBRID mode** for best balance
2. **Check risk weekly** to monitor portfolio health
3. **Never skip stop losses** - they're calculated for you
4. **Read the reasoning** - it explains WHY the idea was generated
5. **Watch concentration** - keep top position under 30%
6. **Diversify** - aim for diversification score > 60
7. **Review disclaimers** - this is educational, not financial advice

---

## 📞 Get Help

- Full guide: `START-ENHANCED-SCANNING.md`
- Implementation report: `ENHANCED-IDEA-SCAN-REPORT.md`
- API docs: Check endpoint descriptions in code

---

## 🔄 Automatic Scans

Scans run every **30 minutes** automatically.

To change:
1. Open `apps/analysis/src/modules/idea-agent/idea-agent.service.ts`
2. Find `@Cron(CronExpression.EVERY_30_MINUTES)`
3. Change to desired schedule:
   - `EVERY_HOUR`
   - `EVERY_6_HOURS`
   - Custom cron expression

---

## ✅ Checklist Before First Use

- [ ] PostgreSQL database running
- [ ] At least one LLM provider configured
- [ ] Portfolio with positions exists
- [ ] Idea tracking enabled on portfolio
- [ ] Analysis service started
- [ ] Tested one scan successfully

---

**Last Updated**: January 19, 2026
