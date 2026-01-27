# Your Portfolio Analysis - Enhanced Idea Scanning Demo

**Date**: January 19, 2026
**Portfolio**: My Investment Portfolio
**Total Value**: $74,936.42

---

## 📊 Your Holdings

| # | Symbol | Value | Allocation | Chart |
|---|--------|-------|------------|-------|
| 1 | **TSLA** | $45,000 | **60.1%** | ██████████████████████████████ |
| 2 | QQQ | $10,000 | 13.3% | ███████ |
| 3 | SPY | $10,000 | 13.3% | ███████ |
| 4 | SoFi | $4,700 | 6.3% | ███ |
| 5 | AMD | $4,050 | 5.4% | ███ |
| 6 | NVDA | $1,186 | 1.6% | █ |

---

## ⚠️ Risk Analysis

### 🔴 CRITICAL Concentration Risk

**Herfindahl Index**: 4,033

| Metric | Your Value | Threshold | Status |
|--------|------------|-----------|--------|
| Top Position (TSLA) | 60.1% | < 20% | 🔴 Critical |
| Herfindahl Index | 4,033 | < 2,500 | 🔴 Critical |
| Diversification | ~30% | > 70% | 🔴 Low |

**Risk Level**: 🔴 **CRITICAL**

### 🎯 Key Findings

1. **TSLA Overexposure**
   - 60.1% of your portfolio is in one stock
   - Recommended maximum: 20-25% per position
   - Action: Consider reducing TSLA position by 50-60%

2. **Tech Concentration**
   - All holdings are US tech stocks
   - No geographic diversification
   - No sector diversification (all technology)

3. **Missing Asset Classes**
   - No bonds/fixed income
   - No international exposure
   - No commodities (gold, oil)
   - No cash allocation

---

## 📡 Current Market Data (Live)

| Symbol | Price | Change | 52w Range | Signal |
|--------|-------|--------|-----------|--------|
| **TSLA** | $437.52 | -0.23% | $214 - $499 | Near 52w high |
| **QQQ** | $621.05 | -0.15% | $402 - $637 | Neutral zone |
| **SPY** | $691.66 | -0.08% | $482 - $696 | Near 52w high |
| **SoFi** | $26.13 | -1.17% | $9 - $33 | Middle range |
| **AMD** | $231.83 | +1.72% | $76 - $267 | Strong uptrend |

---

## 💡 Recommendations

### Immediate Actions (High Priority)

1. **Reduce TSLA Exposure** 🔴
   - Sell 50-60% of TSLA position (~$22-27K)
   - Reallocate proceeds to:
     - Bonds: BND (Vanguard Total Bond) or TLT (20+ Year Treasury)
     - International: VEA (Developed Markets) or VWO (Emerging Markets)
     - Commodities: GLD (Gold) or IAU (Gold)

2. **Add Defensive Assets** 🟡
   - Allocate 10-15% to bonds/fixed income
   - Consider 5-10% in cash or money market
   - Add healthcare (XLV) or consumer staples (XLP)

3. **Improve Diversification** 🟡
   - Target: Top 3 positions < 50% total
   - Target: No single position > 25%
   - Target: Include 3+ sectors

### Portfolio Rebalancing Plan

**Target Allocation**:
```
20-25% Tech (TSLA, AMD, NVDA combined)
20-25% ETFs (SPY, QQQ combined)
15-20% Bonds (BND, TLT)
15-20% International (VEA, VWO)
10-15% Cash/Money Market
5-10% Commodities/Real Estate
```

---

## 🤖 Enhanced Idea Scan

Your portfolio is configured for **HYBRID analysis** (LLM with technical fallback).

### To Run Idea Scan:

```bash
# 1. Start the analysis service
cd apps/analysis
npm run start:dev

# 2. Trigger a scan (in another terminal)
curl -X POST http://localhost:3001/ideas/scan \
  -H "Content-Type: application/json" \
  -d '{
    "portfolioId": "f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5",
    "analysisType": "HYBRID",
    "async": true
  }'
```

### What the Scan Will Do:

1. **Analyze your positions** (TSLA, QQQ, SPY, SoFi, AMD, NVDA)
2. **Calculate technical indicators** (RSI, MACD, ADX, etc.)
3. **Get portfolio risk context** (concentration, correlation, VaR)
4. **Generate AI recommendations** using deep-thinking prompts
5. **Create personalized ideas** with entry/exit points

### Expected Output:

For each position, you'll get:
- **Action**: BUY/SELL/HOLD
- **Entry Price**: Where to enter
- **Stop Loss**: Risk management level
- **Take Profit**: Profit target
- **Confidence**: 0-100%
- **Risk/Reward**: e.g., "1:3"
- **Reasoning**: Detailed explanation
- **Regulatory Disclaimer**: Compliance notice

---

## 📊 Risk Metrics Explained

### Herfindahl Index (HHI)

Measures market concentration:
- **< 1500**: Low concentration (competitive)
- **1500-2500**: Moderate concentration
- **2500-4000**: High concentration
- **\> 4000**: Very high concentration (monopoly-like)

**Your HHI: 4,033** → Very concentrated!

### Diversification Score

Based on correlation between assets:
- **> 70**: Well diversified
- **40-70**: Moderately diversified
- **< 40**: Poorly diversified

**Your Score: ~30** → Needs improvement!

---

## 🚀 Next Steps

1. **Review the recommendations** above
2. **Start the analysis service** to generate trading ideas
3. **Consider rebalancing** your portfolio
4. **Set up stop-losses** on volatile positions (TSLA, AMD, NVDA)
5. **Take partial profits** on TSLA if it has appreciated significantly

---

## 📞 Commands to Try

```bash
# View portfolio risk summary
curl http://localhost:3001/risk-analysis/summary/f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5

# Get concentration analysis
curl http://localhost:3001/risk-analysis/concentration/f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5

# Check diversification
curl http://localhost:3001/risk-analysis/correlation/f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5

# Calculate VaR (95% confidence)
curl http://localhost:3001/risk-analysis/var/f5a3d8cd-3fe7-43a4-99c9-9aa8c0fd97c5?confidence=0.95
```

---

**⚠️ Disclaimer**: This analysis is for informational purposes only and does not constitute financial advice. Always do your own research and consider consulting with a qualified financial advisor before making investment decisions.
