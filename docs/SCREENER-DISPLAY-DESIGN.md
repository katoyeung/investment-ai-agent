# Screener Display Design Plan
## TradingView & Broker-Style Instrument Display

**Document Version:** 1.0
**Last Updated:** 2026-01-30
**Status:** Planning Phase

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [Design Principles](#design-principles)
3. [Layout Architecture](#layout-architecture)
4. [Column System Design](#column-system-design)
5. [Real-Time Data Integration](#real-time-data-integration)
6. [Interactive Features](#interactive-features)
7. [Visual Enhancements](#visual-enhancements)
8. [Implementation Roadmap](#implementation-roadmap)

---

## Executive Summary

This document outlines the design for a TradingView and broker-style instrument display in the screener. The goal is to provide traders with a powerful, real-time instrument discovery and filtering experience that matches industry-leading platforms.

**Key Objectives:**
- Real-time price updates with WebSocket integration
- Customizable column system with save/load configurations
- Advanced filtering with visual filter pills
- Multi-view support (table, heatmap, cards)
- Quick actions (add to watchlist, open chart, trade)
- Responsive design with mobile support

---

## Design Principles

Based on research of TradingView and leading broker platforms, the following design principles guide this implementation:

### 1. **Discover - Decide - Do Framework**
The interface is organized around three core trader workflows:
- **Discover**: Browse instruments, apply filters, scan markets
- **Decide**: View details, analyze metrics, compare instruments
- **Do**: Add to watchlist, open charts, execute trades

### 2. **Data Density vs Readability Balance**
- Show maximum relevant data without overwhelming users
- Use visual hierarchy (size, color, position) to guide attention
- Progressive disclosure: show summary by default, details on demand

### 3. **Real-Time First**
- Prices update live via WebSocket
- Visual flash indicators on price changes
- Last update timestamp displayed
- Connection status indicator

### 4. **Customization**
- Users can customize which columns to display
- Save/load multiple column configurations
- Adjustable column widths (drag to resize)
- Custom filter sets with quick switching

### 5. **Performance**
- Virtual scrolling for large datasets (1000+ instruments)
- Efficient re-renders with React optimization
- Debounced search and filters
- Pagination with infinite scroll option

---

## Layout Architecture

### Overall Page Layout

```
┌─────────────────────────────────────────────────────────────┐
│ Header: Search Bar | View Toggle | Settings | User Menu     │
├──────────┬──────────────────────────────────────────────────┤
│          │ Filter Bar: [Active Filters as Pills] [Add Filter]│
│ Filter   ├──────────────────────────────────────────────────┤
│ Sidebar  │                    Column Headers                 │
│ (250px)  │ ▼ Symbol │ Price │ Change │ Volume │ Market Cap │
│          ├──────────────────────────────────────────────────┤
│          │ Row 1: AAPL  │ 178.25 │ +1.2% │ 45.2M │ 2.8T    │
│ Quick    │ Row 2: GOOGL │ 141.80 │ -0.5% │ 12.1M │ 1.7T    │
│ Filters  │ Row 3: MSFT  │ 378.50 │ +0.8% │ 22.3M │ 2.5T    │
│          │ ...                                              │
│ - Asset  ├──────────────────────────────────────────────────┤
│ - Market │ Pagination: Previous | 1 2 3 ... 10 | Next      │
│ - Sector │ Results: 1,234 instruments                      │
│ - Exch   └──────────────────────────────────────────────────┘
│          │ Connection: ● Live (23ms)                        │
└──────────┴──────────────────────────────────────────────────┘
```

### Responsive Breakpoints

- **Desktop (1280px+)**: Full sidebar + table with 8-10 columns
- **Tablet (768px-1279px)**: Collapsible sidebar + table with 5-6 columns
- **Mobile (<768px)**: Full-width table with horizontal scroll, drawer for filters

---

## Column System Design

### Default Column Set (Trader Essentials)

| Column | Width | Description | Format |
|--------|-------|-------------|--------|
| **Symbol** | 100px | Ticker symbol | Bold, sortable |
| **Name** | 180px | Company/instrument name | Truncated with tooltip |
| **Price** | 100px | Current real-time price | 2-4 decimals, flash on change |
| **Change** | 90px | Price change % | Color-coded (green/red) |
| **Change $** | 90px | Absolute price change | Color-coded |
| **Volume** | 100px | 24h volume | Abbreviated (M/B/T) |
| **Market Cap** | 100px | Market capitalization | Abbreviated (B/T) |
| **Sector** | 140px | GICS sector | Badge style |
| **Exchange** | 100px | Exchange code | Badge style |
| **Type** | 80px | Asset type | Icon + label |
| **52W Range** | 150px | 52-week high/low | Mini progress bar |
| **Actions** | 100px | Quick action buttons | Icons only |

### Optional Advanced Columns

| Category | Columns |
|----------|---------|
| **Valuation** | P/E Ratio, P/B Ratio, P/S Ratio, EPS, Dividend Yield |
| **Technical** | RSI, MACD, SMA-50, SMA-200, 52W High/Low |
| **Volume** | Avg Volume, Volume Ratio, Relative Volume |
| **Performance** | 1D, 1W, 1M, 3M, 6M, YTD, 1Y returns |
| **Analyst** | Rating, Price Target, Target Upside |
| **Institutional** | Institutional Ownership, Insider Trades |
| **Earnings** | EPS Surprise, Revenue Surprise, Next Earnings |

### Column Configuration Features

1. **Add/Remove Columns**
   - Click "+" button to open column picker
   - Searchable list with categories
   - Drag to reorder columns
   - Click to toggle visibility

2. **Column Width Customization**
   - Hover over column divider → cursor changes
   - Drag to resize
   - Double-click to auto-fit
   - Width saved per configuration

3. **Saved Configurations**
   - "Day Trading" setup (Price, Change, Volume, RSI)
   - "Swing Trading" setup (Price, 52W Range, SMA-200, Market Cap)
   - "Investing" setup (P/E, Dividend Yield, EPS, Analyst Rating)
   - Custom configurations with user-defined names

---

## Real-Time Data Integration

### WebSocket Data Flow

```
Market Data Service → WebSocket → Client → React Context → Table Components
           │                                            │
           └── Price Cache (5s) ──────────────────────┘
```

### Real-Time Features

1. **Price Updates**
   - Updates every 5 seconds (crypto) or 60 seconds (stocks)
   - Flash animation on price change (green for up, red for down)
   - Current price highlighted with bold weight
   - Last update timestamp shown in footer

2. **Connection Status**
   - Green dot: Connected and live
   - Yellow dot: Connecting/reconnecting
   - Red dot: Disconnected
   - Ping time displayed (e.g., "23ms")

3. **Change Indicators**
   - Color-coded background flash on update
   - Small arrow icon (▲▼) next to change % showing direction
   - Positive: `+1.25%` in green
   - Negative: `-0.82%` in red
   - Neutral: `0.00%` in gray

4. **Data Refresh Controls**
   - Auto-refresh toggle (default: on)
   - Manual refresh button with loading state
   - Refresh interval selector (5s, 15s, 30s, 60s)
   - Pause updates on hover (prevents jumping while reading)

### Data Caching Strategy

- **Client-side cache**: 5-second TTL for price data
- **Optimistic updates**: Show new data immediately, revert on error
- **Stale while revalidate**: Show cached data, refresh in background
- **Selective subscriptions**: Only subscribe to visible instruments (virtual scrolling)

---

## Interactive Features

### Filtering System

#### Filter Categories

1. **Quick Presets** (One-click filters)
   - "Trending Up" (Price > SMA-50, Volume > Avg)
   - "Oversold" (RSI < 30)
   - "Overbought" (RSI > 70)
   - "High Volatility" (ATR > 2% of price)
   - "Unusual Volume" (Volume > 2x Avg)
   - "52W High" (Price within 5% of high)
   - "52W Low" (Price within 5% of low)

2. **Asset Type Filters**
   - Stocks, Crypto, ETFs, Options, Futures, Forex
   - Multi-select with checkboxes

3. **Market Cap Filters**
   - Mega Cap ($200B+)
   - Large Cap ($10B-$200B)
   - Mid Cap ($2B-$10B)
   - Small Cap ($300M-$2B)
   - Micro Cap (<$300M)

4. **Sector & Industry**
   - 11 GICS sectors
   - Expandable to show industries within sectors

5. **Exchange Filters**
   - NASDAQ, NYSE, AMEX (US)
   - Binance, Coinbase (Crypto)
   - FOREX pairs
   - Regional exchanges (HKEX, LSE, etc.)

6. **Price & Valuation**
   - Price range slider
   - Market cap range slider
   - P/E ratio range
   - Dividend yield toggle (>0%, >2%, >4%)

7. **Performance Filters**
   - Change % (1D, 1W, 1M, YTD, 1Y)
   - Above/below SMA-50 or SMA-200
   - 52W high/low proximity

8. **Volume & Liquidity**
   - Minimum volume threshold
   - Volume vs Average ratio
   - Bid-ask spread max

9. **Technical Indicators**
   - RSI range slider
   - MACD signal
   - Support/resistance levels

#### Filter UX

- **Filter Pills Bar**: Active filters shown as removable pills below search bar
- **Add Filter Button**: Opens filter dialog (Shift+F shortcut)
- **Filter Dialog**:
  - Searchable filter list
  - Category tabs for organization
  - Input type based on filter (slider, checkbox, text input)
  - Live count of matching instruments
- **Saved Filters**: Save frequently used filter combinations
- **Filter Quick-Switch**: Dropdown to switch between saved filter sets

### Sorting

1. **Column Header Sorting**
   - Click column header to sort ascending
   - Click again for descending
   - Third click removes sort
   - Sort indicator (▲▼) shown in column header

2. **Multi-Column Sorting**
   - Hold Shift + click to add secondary sort
   - Sort order shown (1, 2, 3) in headers
   - Drag to reorder sort priority

3. **Quick Sort Options**
   - "Top Gainers"
   - "Top Losers"
   - "Most Active" (by volume)
   - "New Highs"
   - "New Lows"

### Row Actions

1. **Click Row**: Open instrument detail panel/modal
2. **Hover Actions** (revealed on hover):
   - 👁️ Open Chart
   - ⭐ Add to Watchlist
   - 📊 View Details
   - 🛒 Trade (if connected)

3. **Bulk Actions** (with multi-select checkboxes)
   - Add all selected to watchlist
   - Export selected to CSV
   - Compare selected instruments

### View Modes

1. **Table View** (default)
   - Dense data display
   - Sortable columns
   - 10/25/50/100 per page

2. **Card View** (for detailed browsing)
   - Larger cards showing:
     - Symbol, Name, Logo
     - Price with sparkline
     - Key metrics grid
     - Quick actions
   - Grid layout (2-4 columns depending on screen width)

3. **Heatmap View** (market overview)
   - Treemap by market cap or sector
   - Color-coded by performance
   - Size proportional to market cap
   - Click to zoom in

4. **List View** (compact)
   - Symbol + Price + Change only
   - Maximum rows per screen
   - Minimal visual noise

---

## Visual Enhancements

### Color Scheme

Based on trading platform conventions with modern dark mode support:

```css
/* Light Mode */
--bg-primary: #ffffff
--bg-secondary: #f8fafc
--bg-hover: #f1f5f9
--text-primary: #0f172a
--text-secondary: #64748b
--border-color: #e2e8f0

/* Dark Mode */
--bg-primary: #0f172a
--bg-secondary: #1e293b
--bg-hover: #334155
--text-primary: #f8fafc
--text-secondary: #94a3b8
--border-color: #334155

/* Trading Colors */
--bullish: #22c55e  /* Green */
--bearish: #ef4444  /* Red */
--neutral: #64748b  /* Gray */
--accent: #3b82f6   /* Blue for UI elements */
```

### Typography

```css
/* Font Stack */
font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;

/* Sizes */
--text-xs: 0.75rem   /* Labels, badges */
--text-sm: 0.875rem  /* Table body */
--text-base: 1rem    /* Table headers */
--text-lg: 1.125rem  /* Section titles */

/* Weights */
--font-normal: 400    /* Regular text */
--font-medium: 500    /* Table headers */
--font-semibold: 600  /* Emphasis */
--font-bold: 700      /* Symbol, current price */
```

### Component Styling

1. **Table Rows**
   - Alternating row colors (zebra striping) in light mode
   - Hover effect: subtle background color shift
   - Selected row: accent color border or background
   - Flash animation on price update (200ms fade)

2. **Badges**
   - Sector badges: Color-coded by sector (Tech = blue, Finance = green, etc.)
   - Type badges: Icon + colored background
   - Exchange badges: Subtle gray with border

3. **Progress Bars**
   - 52W range: Horizontal bar with current position marker
   - Volume vs Average: Fill indicator
   - RSI: Color gradient from green (30) to red (70)

4. **Sparklines**
   - Mini chart in column (100x30px)
   - Shows intraday or 5-day price history
   - Color-coded: Green if up, Red if down

5. **Tooltips**
   - Hover on truncated text shows full value
   - Hover on numeric values shows additional context
   - Example: Market cap shows "2.8T → $2,800,000,000,000"

6. **Loading States**
   - Skeleton loaders during initial load
   - Pulse animation on live updates
   - Spinner for manual refresh

### Accessibility

- **Keyboard Navigation**: Arrow keys to navigate rows, Enter to select
- **ARIA Labels**: All interactive elements properly labeled
- **Focus Indicators**: Clear focus ring on keyboard navigation
- **Color Contrast**: WCAG AA compliant (4.5:1 for text)
- **Screen Reader**: Table marked with proper ARIA roles
- **Reduced Motion**: Respect `prefers-reduced-motion` for animations

---

## Implementation Roadmap

### Phase 1: Foundation (Week 1-2)

**Backend:**
- [ ] Enhance screener service to include real-time prices
- [ ] Add market data aggregation to screener response
- [ ] Implement WebSocket subscription for visible instruments
- [ ] Add caching layer for price data

**Frontend:**
- [ ] Set up React context for real-time price updates
- [ ] Implement WebSocket connection management
- [ ] Create base table component with virtual scrolling
- [ ] Implement sortable columns with multi-column sort

### Phase 2: Core Features (Week 3-4)

**Filtering System:**
- [ ] Build filter dialog with categories
- [ ] Implement filter pills bar
- [ ] Add saved filter configurations
- [ ] Connect filters to backend API

**Column Customization:**
- [ ] Create column picker component
- [ ] Implement drag-and-drop column reordering
- [ ] Add resizable column widths
- [ ] Save/load column configurations

### Phase 3: Visual Enhancements (Week 5-6)

**Real-Time Updates:**
- [ ] Implement flash animation on price changes
- [ ] Add connection status indicator
- [ ] Add last update timestamp
- [ ] Implement pause-on-hover feature

**UI Polish:**
- [ ] Implement color scheme for light/dark mode
- [ ] Add sparkline charts to price column
- [ ] Create sector badge colors
- [ ] Add progress bars for 52W range
- [ ] Implement row hover actions

### Phase 4: Advanced Views (Week 7-8)

**View Modes:**
- [ ] Card view with detailed instrument cards
- [ ] Heatmap view with treemap visualization
- [ ] Compact list view
- [ ] View switcher component

**Performance:**
- [ ] Optimize re-renders with React.memo
- [ ] Implement efficient virtual scrolling
- [ ] Add pagination with infinite scroll option
- [ ] Lazy load optional columns

### Phase 5: Integration & Polish (Week 9-10)

**Integration:**
- [ ] Connect to watchlist service
- [ ] Add "Open Chart" deep linking
- [ ] Integrate with trade execution (if available)
- [ ] Export to CSV functionality

**Mobile Responsive:**
- [ ] Responsive table with horizontal scroll
- [ ] Drawer for filter sidebar on mobile
- [ ] Touch-friendly row actions
- [ ] Optimized card view for small screens

**Testing:**
- [ ] Unit tests for core components
- [ ] Integration tests for WebSocket
- [ ] E2E tests for key workflows
- [ ] Performance testing with 1000+ instruments
- [ ] Cross-browser testing

### Phase 6: Documentation & Launch (Week 11-12)

**Documentation:**
- [ ] User guide for screener features
- [ ] API documentation for backend endpoints
- [ ] Component storybook for UI library
- [ ] Admin guide for managing screener data

**Launch:**
- [ ] Beta testing with select users
- [ ] Gather feedback and iterate
- [ ] Performance optimization
- [ ] Production deployment

---

## Technical Specifications

### API Endpoints

```
GET /screener/instruments
  Query Params:
    - filters: JSON string of active filters
    - sort: column:direction
    - page: number
    - limit: number
    - columns: array of column names

Response:
  {
    instruments: [...],
    total: 1234,
    page: 1,
    hasMore: true
  }

WebSocket Subscription:
  wss://api.example.com/ws/screener
  Message: { action: "subscribe", symbols: ["AAPL", "GOOGL"] }
  Response: { symbol: "AAPL", price: 178.25, change: 1.25, ... }
```

### Data Models

```typescript
interface ScreenerInstrument {
  id: string;
  symbol: string;
  name: string | null;
  type: InstrumentType;
  exchange: string;

  // Real-time fields
  price: number;
  change: number;          // Percentage
  changeAbs: number;       // Absolute
  volume24h: number;
  lastUpdate: Date;

  // Static fields
  marketCap: number;
  sector: string | null;
  industry: string | null;

  // Optional advanced fields
  pe?: number;
  eps?: number;
  dividendYield?: number;
  rsi?: number;
  sma50?: number;
  sma200?: number;
  week52High?: number;
  week52Low?: number;
  analystRating?: string;
  priceTarget?: number;

  // Metadata
  currency: string;
  isActive: boolean;
}
```

### Technology Stack

**Frontend:**
- React 18 with TypeScript
- TanStack Table (React Table v8) for table logic
- Framer Motion for animations
- Recharts for sparklines
- React Virtual for virtual scrolling
- Zustand or React Context for state management

**Backend:**
- NestJS with Prisma ORM
- WebSocket (Socket.io or native WS)
- Redis for caching (optional)
- PostgreSQL for data persistence

---

## Future Enhancements

### Phase 7+ (Post-Launch)

1. **Advanced Filtering**
   - Custom formula builder (e.g., "Price > SMA-200 AND Volume > Avg * 2")
   - Filter combinations with AND/OR logic
   - Backtesting filters against historical data

2. **AI-Powered Insights**
   - "Instruments like this" recommendations
   - Unusual activity alerts
   - Pattern recognition alerts
   - Sentiment analysis integration

3. **Collaboration**
   - Share filter configurations
   - Community filter library
   - Comment on instruments
   - Follow top traders' screeners

4. **Advanced Visualizations**
   - Candlestick sparklines
   - Volume by Price histogram
   - Correlation matrix view
   - Sector rotation map

5. **Mobile App**
   - Native iOS and Android apps
   - Push notifications for alerts
   - Offline mode with cached data
   - Touch gestures for navigation

---

## Appendix

### References & Inspiration

- [TradingView Screeners Documentation](https://www.tradingview.com/support/solutions/43000718885-tradingview-screeners-walkthrough/)
- [How to use filters in TradingView screener](https://www.tradingview.com/support/solutions/43000718745-how-to-use-filters-in-screener/)
- [DevExperts Trading Platform UX/UI Trends](https://devexperts.com/blog/trading-platform-ux-ui-latest-trends/)
- [OpenWebSolutions Clean Trading Portal UX](https://openwebsolutions.in/blog/stock-market-website-development-clean-trading-portal-ux/)
- [Stock Screeners: Functionality and User Experience](https://freetradeireland.ie/stock-screeners-functionality-filters-and-user-experience/)

### Related Documentation

- [DATA-SOURCES.md](./DATA-SOURCES.md) - Available data sources and integrations
- [QUICK-REFERENCE.md](./QUICK-REFERENCE.md) - System overview and architecture
- [ENTERPRISE-MARKET-DATA-PLATFORM.md](./ENTERPRISE-MARKET-DATA-PLATFORM.md) - Market data infrastructure

---

**Document Owner:** Product Team
**Review Cycle:** Monthly
**Next Review:** 2026-02-28
