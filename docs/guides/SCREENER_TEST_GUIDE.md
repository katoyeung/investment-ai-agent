# Screener Testing Guide

## Quick Start - Get Services Running

```bash
cd /workspace/investment-ai-agent

# Start all services
./start-dev.sh

# Check if services are running
lsof -i :3000 :3002 :3007 :3008 :3009
```

Expected output:
- 3000: Dashboard (Next.js)
- 3002: Market Data Service
- 3007: Portfolio Service
- 3008: Auth Service
- 3009: Instrument Service

---

## Manual Testing Checklist

### Phase 1: Basic Functionality (5 min)

#### 1.1 Page Load
- [ ] Navigate to `http://localhost:3000/screener`
- [ ] Verify page loads without errors
- [ ] Check browser console for errors (F12 → Console)
- [ ] Verify filter sidebar is visible on the left
- [ ] Verify search bar at the top

#### 1.2 Run Screener
- [ ] Click "Run Screener" button (no filters)
- [ ] Verify results appear in the table
- [ ] Check that instruments are displayed
- [ ] Verify connection status shows "Live" (green dot)

#### 1.3 Theme Toggle
- [ ] Toggle dark/light mode
- [ ] Verify sidebar background changes correctly
- [ ] Verify table colors adapt to theme
- [ ] Check text contrast is readable

---

### Phase 2: Real-Time Updates (5 min)

#### 2.1 WebSocket Connection
- [ ] Check for green "Live" indicator
- [ ] Open browser console (F12)
- [ ] Look for: `[ScreenerWebSocket] Connected`
- [ ] Look for: `[ScreenerWebSocket] Subscribed to symbols: [...]`

#### 2.2 Price Updates
- [ ] Wait 10-30 seconds for price updates
- [ ] Watch for flash animations (green/red background flash)
- [ ] Verify prices change in real-time
- [ ] Check "Updated" timestamp refreshes

#### 2.3 Connection Issues
- [ ] Stop market-data service: `kill $(lsof -ti:3002)`
- [ ] Verify indicator turns red ("Disconnected")
- [ ] Restart market-data: `cd apps/market-data && bun run dev`
- [ ] Verify auto-reconnection (indicator turns green)

---

### Phase 3: Filtering (5 min)

#### 3.1 Quick Presets
- [ ] Click "Oversold" preset
- [ ] Click "Run Screener"
- [ ] Verify results match preset
- [ ] Try "Overbought" preset
- [ ] Try "Trending Up" preset

#### 3.2 Asset Types
- [ ] Expand "Asset Type" section
- [ ] Select "CRYPTO"
- [ ] Click "Run Screener"
- [ ] Verify only crypto instruments shown
- [ ] Try "STOCKS"
- [ ] Try multiple selections (CRYPTO + STOCKS)

#### 3.3 Sector Filter
- [ ] Expand "Sector" section
- [ ] Select "Technology"
- [ ] Click "Run Screener"
- [ ] Verify results
- [ ] Select multiple sectors
- [ ] Clear and re-run

#### 3.4 Filter Pills
- [ ] Apply any filter
- [ ] Verify filter pill appears in bar
- [ ] Click "×" on pill to remove
- [ ] Verify filter is removed
- [ ] Click "Clear All" button

---

### Phase 4: Sorting (3 min)

#### 4.1 Single Column Sort
- [ ] Click "Symbol" header
- [ ] Verify ascending sort (▲)
- [ ] Click again
- [ ] Verify descending sort (▼)
- [ ] Click again
- [ ] Verify sort cleared

#### 4.2 Price Sort
- [ ] Click "Price" header
- [ ] Verify sorted by price
- [ ] Click "Change" header
- [ ] Verify sorted by % change
- [ ] Click "Market Cap" header
- [ ] Verify sorted by market cap

---

### Phase 5: Column Customization (5 min)

#### 5.1 Open Column Picker
- [ ] Click "Columns" button
- [ ] Verify modal opens
- [ ] Check all categories are visible
- [ ] Verify presets listed on left

#### 5.2 Toggle Columns
- [ ] Uncheck "Symbol"
- [ ] Click "Apply Changes"
- [ ] Verify Symbol column hidden
- [ ] Re-open picker
- [ ] Check "Symbol"
- [ ] Apply and verify it's back

#### 5.3 Load Preset
- [ ] Open column picker
- [ ] Click "Day Trading" preset
- [ ] Verify columns change
- [ ] Click "Long-term Investing"
- [ ] Verify different column set

#### 5.4 Search Columns
- [ ] Type "RSI" in search
- [ ] Verify only RSI column shown
- [ ] Type "Price"
- [ ] Verify all price-related columns

---

### Phase 6: View Modes (3 min)

#### 6.1 Table View
- [ ] Verify table view is default
- [ ] Check all columns visible
- [ ] Verify horizontal scroll if many columns

#### 6.2 Card View
- [ ] Click "Cards" in view switcher
- [ ] Verify card grid layout
- [ ] Check 1-4 cards per row (responsive)
- [ ] Verify prices still update live
- [ ] Verify card shows: Symbol, Name, Price, Change, Volume, Market Cap

#### 6.3 Switch Back
- [ ] Click "Table" in view switcher
- [ ] Verify table view restored
- [ ] Check sort/filter preserved

---

### Phase 7: Search (2 min)

#### 7.1 Symbol Search
- [ ] Type "AAPL" in search bar
- [ ] Verify results filtered
- [ ] Type "BTC"
- [ ] Verify crypto instruments shown

#### 7.2 Name Search
- [ ] Type "Apple" in search bar
- [ ] Verify Apple Inc. appears
- [ ] Clear search (click ✕)
- [ ] Verify all results back

---

### Phase 8: Saved Screeners (3 min)

#### 8.1 Save Screener
- [ ] Apply some filters
- [ ] Click "Save as Preset"
- [ ] Enter name: "My Test Screener"
- [ ] Click "Save"
- [ ] Verify saved screener appears in list

#### 8.2 Load Saved Screener
- [ ] Expand "Saved Screeners"
- [ ] Click "My Test Screener"
- [ ] Verify filters applied
- [ ] Click "Run Screener"
- [ ] Verify results match

---

## Debug Tools

### Browser Console Commands

Open browser console (F12) and run:

```javascript
// Check WebSocket connection
// Look for Socket.IO instance in window
window.socket?.connected

// Check React state (if React DevTools installed)
// Components → ScreenerWebSocketProvider → prices

// Check local storage for saved preferences
localStorage.getItem('screener-columns')
```

### Network Tab (F12 → Network)

- Filter by "WS" to see WebSocket messages
- Look for `price` events coming through
- Check API calls to `/screeners/run`
- Verify response includes `currentPrice` and `priceChangePercent`

### React DevTools

```bash
# Install React DevTools browser extension if not present
# Then:

# 1. Click React tab in DevTools
# 2. Select ScreenerWebSocketProvider
# 3. Check `prices` state - should have symbol-price pairs
# 4. Check `isConnected` - should be true
# 5. Select EnhancedResultsTable
# 6. Check `sortedResults` - should have instrument data
```

---

## Common Issues & Fixes

### Issue: No real-time prices
**Check:**
1. Is market-data service running? `lsof -i :3002`
2. Is WebSocket connected? Look for green dot
3. Check console for `[ScreenerWebSocket] Connected`
4. Check Network tab for WebSocket connection

**Fix:**
```bash
cd /workspace/investment-ai-agent
./stop-dev.sh
./start-dev.sh
```

### Issue: Prices not updating
**Check:**
1. Are symbols subscribed? Check console for `Subscribed to symbols`
2. Wait 30-60 seconds (crypto updates every 5s, stocks every 60s)
3. Check if prices in API response: `/api/v1/quotes?symbols=BTCUSDT`

**Fix:**
- Manually trigger price fetch in market-data service
- Check market-data service logs

### Issue: Column picker not working
**Check:**
1. Open console - any errors?
2. Check if modal is rendered (DOM inspector)
3. Try clicking "Columns" button again

**Fix:**
- Refresh page
- Clear browser cache

### Issue: Filter sidebar dark in light mode
**Already fixed** - should now show white background in light mode

### Issue: No instruments returned
**Check:**
1. Database has instruments? Check Prisma Studio
2. API returning results? Check Network tab
3. Filters too restrictive? Try with no filters

**Fix:**
```bash
# Check database
cd packages/database
bunx prisma studio

# Seed instruments if needed
bun run db:seed
```

---

## Performance Testing

### Load Test (1000+ instruments)

```bash
# Check if you have 1000+ instruments
curl -X POST http://localhost:3010/api/v1/screeners/run \
  -H "Content-Type: application/json" \
  -d '{"filters": {}}' \
  | jq '.total'
```

If < 1000 instruments, add more:
```bash
cd packages/database
bun run db:seed
```

Then test:
- [ ] Table scrolls smoothly
- [ ] No lag when sorting
- [ ] Price updates don't freeze UI
- [ ] Memory usage stable (Chrome Task Manager)

---

## Automated Smoke Test Script

Create `test-screener.sh`:

```bash
#!/bin/bash

echo "🧪 Screener Smoke Test"
echo "======================"

# Check services
echo "1. Checking services..."
for port in 3000 3002 3009; do
  if lsof -i :$port > /dev/null 2>&1; then
    echo "  ✅ Port $port is running"
  else
    echo "  ❌ Port $port is NOT running"
  fi
done

# Test API
echo ""
echo "2. Testing screener API..."
response=$(curl -s -X POST http://localhost:3010/api/v1/screeners/run \
  -H "Content-Type: application/json" \
  -d '{"filters": {}}')

count=$(echo $response | jq -r '.total // 0')
if [ "$count" -gt 0 ]; then
  echo "  ✅ API returns $count instruments"
else
  echo "  ❌ API returned no instruments"
fi

# Test prices endpoint
echo ""
echo "3. Testing prices endpoint..."
prices=$(curl -s "http://localhost:3002/api/market-data/v1/quotes?symbols=BTCUSDT")
has_price=$(echo $prices | jq -r '.data | length')
if [ "$has_price" -gt 0 ]; then
  echo "  ✅ Market data returns prices"
else
  echo "  ❌ Market data not returning prices"
fi

echo ""
echo "======================"
echo "✨ Smoke test complete!"
echo ""
echo "Next steps:"
echo "1. Open http://localhost:3000/screener"
echo "2. Run through the manual testing checklist above"
```

Run it:
```bash
chmod +x test-screener.sh
./test-screener.sh
```

---

## Quick Test Commands

```bash
# Test all services are up
curl -s http://localhost:3000 > /dev/null && echo "✅ Dashboard running"
curl -s http://localhost:3002/api/market-data/health > /dev/null && echo "✅ Market data running"
curl -s http://localhost:3010/api/v1/screeners > /dev/null && echo "✅ Instrument service running"

# Test WebSocket (requires websocat or wscat)
# If not installed: apt-get install websocat
echo '{"symbols":["BTCUSDT"]}' | websocat ws://localhost:3008/ws/market

# Test API returns instruments
curl -X POST http://localhost:3010/api/v1/screeners/run \
  -H "Content-Type: application/json" \
  -d '{"filters": {}}' | jq '.total'

# Test real-time prices
curl -s "http://localhost:3002/api/market-data/v1/quotes?symbols=BTCUSDT,AAPL" | jq '.data[] | {symbol, price, changePercent24h}'
```

---

## Expected Results Reference

### Successful Run Screener Response:
```json
{
  "screenerId": "adhoc",
  "instruments": [
    {
      "id": "1",
      "symbol": "AAPL",
      "name": "Apple Inc.",
      "type": "STOCK",
      "exchange": "NASDAQ",
      "currentPrice": 178.25,
      "priceChangePercent": 1.25,
      "priceChange24h": 2.20,
      "volume24h": 45000000,
      "marketCap": 2800000000000,
      "sector": "Technology",
      "industry": "Consumer Electronics"
    }
  ],
  "total": 500,
  "timestamp": "2024-01-30T10:30:00.000Z"
}
```

### WebSocket Price Update:
```json
{
  "symbol": "AAPL",
  "price": 178.50,
  "change24h": 2.45,
  "changePercent24h": 1.39,
  "volume24h": 45200000,
  "timestamp": "2024-01-30T10:30:05.000Z"
}
```

---

## Testing Tips

1. **Start Fresh** - Clear browser cache before testing
2. **Test Incrementally** - Don't try everything at once
3. **Use Console** - Keep browser console open to spot errors
4. **Test Both Themes** - Toggle dark/light mode frequently
5. **Test Responsive** - Resize browser window to test mobile
6. **Document Issues** - Screenshot bugs with console errors
7. **Test Edge Cases** - Empty results, single result, 1000+ results

---

## Next Steps After Testing

If you find bugs:
1. Note the exact steps to reproduce
2. Copy console errors
3. Screenshot the issue
4. Check service logs: `tail -f /tmp/<service>.log`

If everything works:
1. ✅ All manual tests pass
2. ✅ Real-time updates working
3. ✅ All view modes functional
4. ✅ No console errors
5. ✅ Performance is good

Then you're ready for production! 🚀
