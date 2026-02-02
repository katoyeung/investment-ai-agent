# Data Source Providers - Database Configuration Guide

## Overview

Content service connectors now use **database-based configuration** instead of environment variables. This allows:
- Dynamic configuration changes without restart
- Centralized API key management
- Easy provider activation/deactivation
- Consistent pattern across all data sources

---

## Database Schema

### `data_source_providers` Table

```sql
CREATE TABLE data_source_providers (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name         TEXT UNIQUE NOT NULL,           -- e.g., "finnhub", "sec-edgar"
  displayName  TEXT NOT NULL,                  -- e.g., "Finnhub", "SEC EDGAR"
  type         TEXT NOT NULL,                  -- e.g., "earnings", "news", "filings"
  authConfig   JSONB DEFAULT '{}',              -- {apiKey: string, ...}
  isActive     BOOLEAN DEFAULT true,
  rateLimitRpm INT,
  metadata     JSONB DEFAULT '{}',
  createdAt    TIMESTAMP DEFAULT now(),
  updatedAt    TIMESTAMP DEFAULT now()
);
```

---

## Current Providers

| name | displayName | type | authConfig | isActive |
|------|-------------|------|------------|----------|
| `finnhub` | Finnhub | earnings | {apiKey: ""} | true |
| `marketaux` | Marketaux | news | {apiKey: ""} | false |
| `sec-edgar` | SEC EDGAR | filings | {} | true |

---

## Managing Providers

### Option 1: Direct SQL (Fastest)

```sql
-- Update Finnhub API key
UPDATE data_source_providers
SET authConfig = '{"apiKey": "your_actual_api_key_here"}'
WHERE name = 'finnhub';

-- Verify
SELECT name, displayName, isActive,
  jsonb_extract_path_text(authConfig, 'apiKey') as api_key_set
FROM data_source_providers;
```

### Option 2: Node.js Script

Create `update-provider.js`:

```javascript
const { PrismaClient } = require('@investment-ai/database');

const prisma = new PrismaClient();

async function updateProvider(name, apiKey) {
  const provider = await prisma.dataSourceProvider.upsert({
    where: { name },
    update: {
      authConfig: { apiKey },
      isActive: !!apiKey,
    },
    create: {
      name,
      displayName: name.charAt(0).toUpperCase() + name.slice(1),
      type: 'custom',
      authConfig: { apiKey },
      isActive: !!apiKey,
    },
  });

  console.log(`✅ Updated ${provider.name}:`, {
    isActive: provider.isActive,
    hasApiKey: !!provider.authConfig?.apiKey,
  });

  await prisma.$disconnect();
}

// Usage: node update-provider.js finnhub your_api_key
const name = process.argv[2];
const apiKey = process.argv[3];

if (!name || !apiKey) {
  console.error('Usage: node update-provider.js <provider-name> <api-key>');
  process.exit(1);
}

updateProvider(name, apiKey);
```

Run:
```bash
node update-provider.js finnhub your_actual_api_key_here
```

### Option 3: API Endpoint (Future)

Will be implemented in content service:
```
POST /api/content/admin/providers/:name
{
  "authConfig": { "apiKey": "..." },
  "isActive": true
}
```

---

## Connector Behavior

### Priority Order for API Keys

1. **Database** (`data_source_providers.authConfig`)
2. **Environment Variable** (fallback for backward compatibility)
3. **Null** (connector disabled)

### Finnhub Connector Example

```typescript
private async getApiKey(): Promise<string> {
  // 1. Try database
  const dbKey = await this.dataSourceProviderService.getApiKey("finnhub");
  if (dbKey) {
    return dbKey;
  }

  // 2. Fallback to environment
  const envKey = this.configService.get<string>("FINNHUB_API_KEY") || "";
  if (envKey) {
    this.logger.warn("Using FINNHUB_API_KEY from environment - consider migrating to database");
  }

  return envKey;
}
```

---

## Testing Configuration

### 1. Check Health Endpoint

```bash
curl http://localhost:3010/api/content/health | jq '.connectors'
```

Expected output:
```json
[
  { "name": "marketaux", "healthy": false },
  { "name": "google-news", "healthy": true },
  { "name": "sec-edgar", "healthy": true },
  { "name": "finnhub-earnings", "healthy": true }  ← Should be true
]
```

### 2. Test Finnhub Ingestion

```bash
curl -X POST http://localhost:3010/api/content/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "source": "finnhub-earnings",
    "symbols": ["AAPL"],
    "limit": 2
  }' | jq '.'
```

### 3. Verify Database Lookup

```bash
# Check logs for database lookup
tail -f /tmp/content-service.log | grep -i "datasource\|finnhub"
```

Expected logs:
```
[DataSourceProviderService] Loaded 6 active data source providers
[FinnhubEarningsConnector] Using API key from database
```

---

## Adding New Providers

### 1. Insert into Database

```sql
INSERT INTO data_source_providers (name, displayName, type, authConfig, isActive, rateLimitRpm, metadata)
VALUES (
  'polygon-io',
  'Polygon.io',
  'stocks',
  '{"apiKey": ""}'::jsonb,
  true,
  5,
  '{"description": "US stocks data", "website": "https://polygon.io"}'::jsonb
);
```

### 2. Create Connector Service

Follow the pattern in `finnhub-earnings-connector.service.ts`:

```typescript
@Injectable()
export class PolygonConnector extends BaseConnectorService implements IContentConnector {
  readonly name = "polygon-io";
  readonly documentType = DocumentType.NEWS_ARTICLE;
  private readonly providerName = "polygon";

  constructor(
    private configService: ConfigService,
    private dataSourceProviderService: DataSourceProviderService,
  ) {
    super();
  }

  private async getApiKey(): Promise<string> {
    const dbKey = await this.dataSourceProviderService.getApiKey(this.providerName);
    if (dbKey) return dbKey;

    const envKey = this.configService.get<string>("POLYGON_API_KEY") || "";
    return envKey;
  }
  // ... rest of connector
}
```

### 3. Register in ConnectorsModule

```typescript
@Module({
  imports: [DataSourceProviderModule],
  providers: [PolygonConnector],
  exports: [PolygonConnector],
})
export class ConnectorsModule {}
```

---

## Seeding Providers

The seed script (`packages/database/src/seed.ts`) automatically creates default providers:

```typescript
const dataSourceProviders = [
  {
    name: "finnhub",
    displayName: "Finnhub",
    type: "earnings",
    authConfig: { apiKey: process.env.FINNHUB_API_KEY || "" },
    isActive: true,
    rateLimitRpm: 60,
    metadata: {
      description: "Earnings transcripts and financial data",
      website: "https://finnhub.io",
      features: ["earnings_transcripts", "news", "financials"],
    },
  },
  // ... more providers
];
```

Run seed:
```bash
cd packages/database
npm run build
node dist/seed.js
```

---

## Troubleshooting

### Provider shows as unhealthy

**Problem:** `"healthy": false` in health check

**Solutions:**
1. Check if provider exists in database:
   ```sql
   SELECT * FROM data_source_providers WHERE name = 'finnhub';
   ```

2. Check if API key is set:
   ```sql
   SELECT authConfig FROM data_source_providers WHERE name = 'finnhub';
   ```

3. Check if provider is active:
   ```sql
   UPDATE data_source_providers SET isActive = true WHERE name = 'finnhub';
   ```

4. Restart content service to reload cache

### "Provider not found in database"

**Problem:** Connector logs this warning

**Solution:** Run seed script or manually insert provider

### "Using API key from environment" warning

**Problem:** Connector falling back to environment variable

**Solution:** Update database with API key:
```sql
UPDATE data_source_providers
SET authConfig = '{"apiKey": "your_key"}'
WHERE name = 'finnhub';
```

---

## API Reference (DataSourceProviderService)

```typescript
class DataSourceProviderService {
  // Get provider by name
  async getProvider(name: string): Promise<DataSourceProvider | null>;

  // Get API key from authConfig
  async getApiKey(name: string): Promise<string | null>;

  // Get full authConfig
  async getAuthConfig(name: string): Promise<any>;

  // Check if provider is active
  async isProviderActive(name: string): Promise<boolean>;

  // Get all active providers
  async getActiveProviders(): Promise<DataSourceProvider[]>;

  // Get providers by type
  async getProvidersByType(type: string): Promise<DataSourceProvider[]>;

  // Refresh cache from database
  async refreshCache(): Promise<void>;

  // Create or update provider
  async upsertProvider(data: {
    name: string;
    displayName: string;
    type: string;
    authConfig: any;
    isActive?: boolean;
    rateLimitRpm?: number;
    metadata?: any;
  }): Promise<DataSourceProvider>;

  // Deactivate provider
  async deactivateProvider(name: string): Promise<void>;

  // Activate provider
  async activateProvider(name: string): Promise<DataSourceProvider>;
}
```

---

## Migration from Environment Variables

### Before (Old Way)

```bash
# .env file
FINNHUB_API_KEY=your_key
MARKETAUX_API_KEY=another_key
SEC_API_KEY=sec_key
```

### After (New Way)

```bash
# .env file (optional - for seeding only)
FINNHUB_API_KEY=your_key

# Or skip .env entirely and set directly in database
```

```sql
-- Set API keys directly in database
UPDATE data_source_providers
SET authConfig = '{"apiKey": "your_key"}'
WHERE name = 'finnhub';
```

---

## Security Notes

1. **API Keys are stored as JSONB** - Consider encryption for production
2. **Database access required** - Limit who can update `data_source_providers`
3. **Audit trail** - The `updatedAt` field tracks changes
4. **Environment variables still work** - As fallback during migration

---

**Implementation Date:** 2026-02-01
**Status:** ✅ Active
**Migration:** Optional (fallback to env vars)
