# Data Sources - Current Implementation

## 📡 Real-Time Data (Currently Active)

### 1. Binance API (Crypto)
**Status**: ✅ **ACTIVE - In Production**

**Endpoints Used**:
```javascript
// 24-hour ticker data
https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT

// Historical candles (for technical analysis)
https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=50
```

**Data Retrieved**:
- Current price
- 24h price change %
- 24h volume (quote and base)
- 24h high/low
- Historical OHLCV candles

**Rate Limit**: 1200 requests/minute

**Cost**: FREE (no API key required)

---

### 2. Yahoo Finance API (Stocks/ETFs)
**Status**: ✅ **ACTIVE - In Production**

**Endpoints Used**:
```javascript
// Historical data with metadata
https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=1y
```

**Data Retrieved**:
- Current price and previous close
- Historical OHLCV (up to 1 year)
- 52-week high/low
- Market cap
- Trading volume
- Some financial metrics (P/E, etc.)

**Rate Limit**: ~2000 requests/hour (unofficial)

**Cost**: FREE (no API key required)

**Note**: This is Yahoo's public API - not officially documented but widely used

---

## 🤖 LLM Providers (Configured in Database)

**Status**: ✅ **ACTIVE - Configurable**

**How to Check**:
```sql
SELECT name, type, api_endpoint, is_active 
FROM llm_providers 
WHERE is_active = true;
```

**Supported Providers**:
- OpenAI (GPT-4, GPT-3.5)
- Anthropic (Claude Opus, Sonnet, Haiku)
- Ollama (local models)
- OpenRouter (multi-provider)
- Custom endpoints

**Cost**: Varies by provider (paid API usage)

---

## 📊 Technical Indicators (Calculated Locally)

**Status**: ✅ **ACTIVE - Computed from Price Data**

**Indicators Calculated**:
- RSI (Relative Strength Index)
- MACD (Moving Average Convergence Divergence)
- EMA (Exponential Moving Average)
- Bollinger Bands
- ATR (Average True Range)
- ADX (Average Directional Index)
- Stochastic Oscillator
- Williams %R
- CCI (Commodity Channel Index)

**Source**: Raw price data from Binance/Yahoo Finance

---

## ⏳ Placeholder Data (Not Implemented Yet)

### 1. Fund Flow Data
**Status**: ⚠️ **ESTIMATED - Not Real Data**

**Current Implementation**:
```javascript
// Estimated from volume and price changes
const estimatedFlow = quoteVolume * (priceChangePercent / 100);
```

**Real Data Sources Needed**:
- **Crypto**: CoinGlass, Glassnode, CryptoQuant
- **Stocks**: Bloomberg, Reuters, FactSet

---

### 2. Institutional Holdings
**Status**: ⚠️ **PLACEHOLDER - Returns Empty Data**

**Current Implementation**:
```javascript
return {
  symbol,
  totalHoldings: 0,
  institutionalCount: 0,
  topHolders: [],
  insiderTrading: [],
  ownershipPercentage: 0,
  lastUpdated: new Date(),
};
```

**Real Data Sources Needed**:
- SEC EDGAR (Form 13F filings)
- Bloomberg Terminal
- FactSet
- Nasdaq Fund Network

---

### 3. Analyst Ratings
**Status**: ⚠️ **PLACEHOLDER - Returns Null**

**Current Implementation**:
```javascript
// Returns null - no data available
const yahooData = await this.fetchYahooAnalystData(symbol);
// Not fully implemented
```

**Real Data Sources Needed**:
- TipRanks API
- MarketBeat
- Zack's Investment Research
- Yahoo Finance (analyst estimates - premium)
- Seeking Alpha

---

## 🗄️ Database Sources (Internal)

### 1. User Portfolios & Positions
**Source**: `portfolios` and `positions` tables in PostgreSQL

### 2. Prompt Templates
**Source**: `prompt_library` table in PostgreSQL
- Deep thinking prompts
- Portfolio context prompts

### 3. LLM Configuration
**Source**: `llm_providers` and `llm_models` tables in PostgreSQL

---

## 📈 Summary Table

| Data Type | Source | Status | API Key Required |
|-----------|--------|--------|------------------|
| Crypto Prices | Binance API | ✅ Active | No |
| Crypto History | Binance API | ✅ Active | No |
| Stock Prices | Yahoo Finance | ✅ Active | No |
| Stock History | Yahoo Finance | ✅ Active | No |
| Technical Indicators | Local Calculation | ✅ Active | N/A |
| LLM Analysis | DB Configured | ✅ Active | Yes (per provider) |
| Fund Flows | Estimated | ⚠️ Partial | No |
| Institutional Holdings | Placeholder | ❌ Inactive | Yes (future) |
| Analyst Ratings | Placeholder | ❌ Inactive | Yes (future) |
| Portfolio Data | PostgreSQL | ✅ Active | N/A |
| Prompts | PostgreSQL | ✅ Active | N/A |

---

## 🔑 API Keys Required

Currently, you only need API keys for:
1. **LLM Providers** (for idea generation)
   - OpenAI API key
   - Anthropic API key
   - Or other configured providers

**All market data is currently FREE** (Binance + Yahoo Finance public APIs)

---

## 🚀 To Add Premium Data Sources

### 1. CoinGlass (Crypto Fund Flows)
```javascript
// Example integration needed
fetch('https://api.coinglass.com/api/v1/fund_flow')
```

### 2. SEC EDGAR (Institutional Holdings)
```javascript
// Example integration needed
fetch('https://www.sec.gov/files/edgar/data/')
```

### 3. TipRanks (Analyst Ratings)
```javascript
// Example integration needed
fetch('https://api.tipranks.com/api/v2/stocks/getAnalystsRanking/')
```

---

## 💰 Current Costs

**Per Month** (approximate):
- Binance API: **$0**
- Yahoo Finance: **$0**
- LLM Provider: **$5-$50** (depending on usage)
- Database: **$0** (your own PostgreSQL)
- **Total**: **$5-$50/month**

**With Premium Add-ons** (future):
- CoinGlass: ~$200/month
- TipRanks: ~$300/month
- Bloomberg: ~$2,000+/month

---

## ⚡ Performance

**Data Refresh Rates**:
- Crypto prices: Real-time (via scan)
- Stock prices: Daily (Yahoo Finance delayed ~15min)
- Technical indicators: Calculated on scan
- Portfolio risk: Calculated on scan
- Ideas generated: Every 30 minutes (cron)

---

## 📝 Code References

**Crypto Data Fetching**:
`apps/analysis/src/modules/idea-agent/idea-agent.service.ts:322-432`

**Stock Data Fetching**:
`apps/analysis/src/modules/idea-agent/idea-agent.service.ts:437-580`

**Data Collector Service**:
`apps/analysis/src/modules/data-collector/market-data-collector.service.ts`

**Risk Analyzer**:
`apps/analysis/src/modules/risk-analyzer/portfolio-risk-analyzer.service.ts`

---

## 🔍 Verification

To see what's actively being used in a scan, check the logs:

```bash
# When a scan runs, you'll see:
# "Fetching enhanced data for {symbol} from Yahoo Finance..."
# "Calculating enhanced technical indicators..."
# "Using deep-thinking prompt template for enhanced analysis..."
```

---

**Last Updated**: January 19, 2026
