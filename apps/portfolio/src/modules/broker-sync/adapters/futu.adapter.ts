import { Injectable, Logger } from '@nestjs/common';
import { BrokerAdapter, BrokerPosition } from '../interfaces/broker-adapter.interface';
import { FutuConnector, FutuPosition, TrdEnv, TrdMarket } from '@investment-ai/connectors';

@Injectable()
export class FutuAdapter implements BrokerAdapter {
  readonly name = 'futu';
  private readonly logger = new Logger(FutuAdapter.name);
  private connector?: FutuConnector;

  validateConfig(credentials: any): boolean {
    // Futu uses OpenD connection with additionalConfig
    // Handle both nested structure {futu: {...}} and flat structure {...}
    const configWrapper = credentials.additionalConfig || credentials;
    const config = configWrapper.futu || configWrapper;
    return !!(config?.host || config?.port || config?.markets || config?.trdEnv !== undefined);
  }

  /**
   * Fetch positions from Futu OpenD
   */
  async fetchPositions(credentials: any): Promise<BrokerPosition[]> {
    this.logger.log('==========================================');
    this.logger.log('Fetching positions from Futu (live)');
    this.logger.log('==========================================');

    // Extract config from credential object
    // Handle both nested structure {futu: {...}} and flat structure {...}
    this.logger.log('Raw credentials structure:', JSON.stringify(credentials, null, 2));

    const configWrapper = credentials.additionalConfig || credentials;
    const config = configWrapper.futu || configWrapper; // Handle nested structure

    this.logger.log('Extracted config:', JSON.stringify(config, null, 2));

    const host = config.host || '127.0.0.1';
    const port = config.port || 11111;
    const markets = config.markets || [TrdMarket.HK, TrdMarket.US, TrdMarket.CN];
    const trdEnv = config.trdEnv ?? TrdEnv.Simulate;

    this.logger.log(`✓ Final config: host=${host}, port=${port}, markets=[${markets.join(',')}], trdEnv=${trdEnv}`);

    try {
      // Create connector instance
      this.connector = new FutuConnector({
        host,
        port,
        filterMarket: undefined, // Don't filter at connector level
      });

      // Connect to OpenD
      await this.connector.connect();
      await this.connector.initConnect('investment-ai-agent', 101);

      // Get accounts
      const accounts = await this.connector.getAccList(0, 1, true);

      if (accounts.length === 0) {
        this.logger.warn('No Futu accounts found');
        return [];
      }

      this.logger.log(`Found ${accounts.length} Futu account(s) from OpenD`);

      // Log ALL accounts
      this.logger.log(`======== ALL ACCOUNTS FROM FUTU OPEND ========`);
      accounts.forEach((acc, idx) => {
        const envName = acc.trdEnv === TrdEnv.Real ? 'REAL' : 'SIMULATE';
        const accMarkets = acc.trdMarketAuthList?.map(m => {
          const names = {1: 'HK', 2: 'US', 3: 'CN', 4: 'JP', 5: 'SG'};
          return names[m] || `Market${m}`;
        }).join(',') || 'none';
        this.logger.log(`  [${idx + 1}] AccountID: ${acc.accID} | Env: ${envName} (${acc.trdEnv}) | Markets: [${accMarkets}] | AccType: ${acc.accType ?? '?'}`);
      });
      this.logger.log(`==============================================`);
      this.logger.log(`Configured market filter: [${markets.map(m => {
        const names = {1: 'HK', 2: 'US', 3: 'CN', 4: 'JP', 5: 'SG'};
        return names[m] || m;
      }).join(',')}]`);
      this.logger.log(`Will sync ALL accounts, filter by market after fetching`);
      this.logger.log(`==============================================`);

      // Fetch positions from accounts matching the configured trdEnv
      const allPositions: FutuPosition[] = [];
      const seenPositionKeys = new Set<string>(); // Track unique positions by "symbol_market"

      for (const account of accounts) {
        const envName = account.trdEnv === TrdEnv.Real ? 'REAL' : 'SIMULATE';

        // Skip accounts that don't match the configured environment
        if (account.trdEnv !== trdEnv) {
          this.logger.log(`✗ SKIP Account ${account.accID}: Environment ${envName} (trdEnv=${account.trdEnv}) does not match configured trdEnv=${trdEnv}`);
          continue;
        }

        this.logger.log(`→ Processing Account ${account.accID} (${envName}, trdEnv=${account.trdEnv})`);

        try {
          // Fetch positions once per account using the account's OWN trdEnv
          // The Futu API returns all positions regardless of market parameter
          const fetchMarket = account.trdMarketAuthList?.[0] || markets[0];
          const positions = await this.connector.getPositionList(
            account.accID,
            account.trdEnv,  // Use account's own trdEnv, NOT the config trdEnv!
            fetchMarket
          );

          this.logger.log(`Account ${account.accID}: Received ${positions.length} position(s) from Futu API`);

          // Log ALL positions received for debugging
          positions.forEach((p, idx) => {
            this.logger.log(`  [${idx + 1}] ${p.code} | Market: ${p.positionMarket} | Qty: ${p.qty} | Currency: ${p.currency}`);
          });

          // Market mapping
          const marketMap: Record<string, number> = {
            'HK': 1,
            'US': 2,
            'CN': 3,
            'JP': 4,
            'SG': 5,
          };
          const marketNameMap: Record<number, string> = {
            1: 'HK',
            2: 'US',
            3: 'CN',
            4: 'JP',
            5: 'SG',
          };

          // Filter out positions with zero quantity and deduplicate by symbol
          const validPositions = positions.filter(p => {
            if (p.qty <= 0) {
              this.logger.log(`  ✗ SKIP ${p.code}: Qty=${p.qty} (zero quantity)`);
              return false;
            }

            // Filter by configured markets
            // Map positionMarket string to TrdMarket enum number
            const positionMarketNum = marketMap[p.positionMarket];

            this.logger.log(`  → Checking ${p.code}: positionMarket=${p.positionMarket} (${positionMarketNum}), configured=[${markets.map(m => marketNameMap[m] || m).join(',')}]`);

            if (positionMarketNum === undefined) {
              this.logger.log(`  ✗ SKIP ${p.code}: Unknown market "${p.positionMarket}"`);
              return false;
            }

            if (!markets.includes(positionMarketNum)) {
              this.logger.log(`  ✗ SKIP ${p.code}: Market ${p.positionMarket} not in configured markets [${markets.join(',')}]`);
              return false;
            }

            // Create a unique key: symbol + market to prevent duplicates
            const posKey = `${p.code}_${p.positionMarket}`;
            if (seenPositionKeys.has(posKey)) {
              this.logger.log(`  ✗ SKIP ${p.code}: Duplicate position (${p.positionMarket})`);
              return false;
            }

            this.logger.log(`  ✓ PASS ${p.code}: Market ${p.positionMarket} matched, qty=${p.qty}`);
            seenPositionKeys.add(posKey);
            return true;
          });

          allPositions.push(...validPositions);
          this.logger.log(`──────────────────────────────────────────`);
          this.logger.log(`Account ${account.accID}: ${validPositions.length}/${positions.length} positions passed filter`);
          this.logger.log(`──────────────────────────────────────────`);
        } catch (error) {
          this.logger.warn(
            `Failed to fetch positions for account ${account.accID}: ${error}`
          );
        }
      }

      this.logger.log(`==========================================`);
      this.logger.log(`✓ FINAL RESULT: ${allPositions.length} positions passed ALL filters`);
      if (allPositions.length > 0) {
        allPositions.forEach((p, idx) => {
          this.logger.log(`  [${idx + 1}] ${p.code} [${p.positionMarket}] - Qty: ${p.qty}`);
        });
      }
      this.logger.log(`==========================================`);

      // Map to standard format
      return allPositions.map(this.mapToStandardFormat.bind(this));
    } finally {
      // Disconnect connector
      if (this.connector) {
        this.connector.disconnect();
      }
    }
  }

  /**
   * Map Futu position to standard BrokerPosition format
   */
  mapToStandardFormat(position: FutuPosition): BrokerPosition {
    // DEBUG: Log todayPlVal values to verify mapping
    if (Math.random() < 0.2) { // Log ~20% of positions to avoid spam
      this.logger.debug(
        `[MAP] ${position.code}[${position.positionMarket}]: ` +
        `FutuPosition.todayPlVal=${position.todayPlVal} (type=${typeof position.todayPlVal})`
      );
    }
    // Determine asset type from market
    let assetType: 'STOCK' | 'CRYPTO' | 'ETF' | 'OPTION' | 'FOREX' = 'STOCK';

    // Map market to asset type
    switch (position.positionMarket) {
      case 'HK':
      case 'US':
      case 'CN':
      case 'SG':
      case 'JP':
        assetType = 'STOCK';
        break;
      default:
        assetType = 'STOCK';
    }

    // Convert Futu symbol to standard format
    // Use positionMarket field to determine market and add appropriate suffix
    let symbol = position.code;

    // Remove existing prefix if present (e.g., "HK.00700" or "US.AAPL")
    if (symbol.includes('.')) {
      const parts = symbol.split('.');
      symbol = parts[1]; // Get the part after the dot
    }

    // Add market suffix based on positionMarket field
    switch (position.positionMarket) {
      case 'HK':
        symbol = `${symbol}.HK`;
        break;
      case 'US':
        // US stocks don't need suffix
        break;
      case 'CN':
        symbol = `${symbol}.SH`; // Default to Shanghai for China
        break;
      case 'SG':
        symbol = `${symbol}.SI`;
        break;
      case 'JP':
        symbol = `${symbol}.T`;
        break;
      default:
        // If no market info, keep as-is
        break;
    }

    // Convert currency number to string code
    // Futu currency codes: 0=Unknown, 1=HKD, 2=USD, 3=CNY, 4=SGD, 5=JPY
    const currencyMap: Record<number, string> = {
      0: 'UNKNOWN',
      1: 'HKD',
      2: 'USD',
      3: 'CNY',
      4: 'SGD',
      5: 'JPY',
    };
    const currencyCode = typeof position.currency === 'number'
      ? (currencyMap[position.currency] || 'USD')
      : position.currency;

    // Calculate avgCost with multiple fallback options
    // Priority: costPrice (even if valid=false for sim accounts) > dilutedCost > averageCost > 0
    // Note: costPriceValid=false in simulated accounts doesn't mean costPrice is invalid!
    let avgCost = 0;
    if (position.costPrice > 0) {
      // Use costPrice even if valid=false (sim accounts often have valid=false but correct prices)
      avgCost = position.costPrice;
    } else if (position.dilutedCost > 0) {
      avgCost = position.dilutedCost;
    } else if (position.averageCost > 0) {
      avgCost = position.averageCost;
    }

    // Use marketValue as fallback for currentPrice if nominalPrice is 0
    // currentPrice = marketValue / quantity
    let currentPrice = position.nominalPrice;
    if ((currentPrice === 0 || !currentPrice) && position.marketVal > 0 && position.qty > 0) {
      currentPrice = position.marketVal / position.qty;
    }

    // Debug log for first few positions to see what values we're getting
    if (Math.random() < 0.1) { // Log ~10% of positions to avoid spam
      this.logger.debug(
        `Position ${position.code} [${position.positionMarket}] -> ${symbol}: ` +
        `costPrice=${position.costPrice} (valid=${position.costPriceValid}), ` +
        `dilutedCost=${position.dilutedCost}, avgCost=${position.averageCost}, ` +
        `nominalPrice=${position.nominalPrice}, marketVal=${position.marketVal}, ` +
        `final avgCost=${avgCost}, currentPrice=${currentPrice}`
      );
    }

    const brokerPosition: BrokerPosition = {
      symbol,
      name: position.stockName,
      quantity: position.qty,
      avgCost,
      currentPrice: currentPrice || undefined,
      currency: currencyCode,
      assetType,
      // FUTU-specific Today's P&L fields
      todayPlVal: position.todayPlVal,
      todayBuyQty: position.todayBuyQty,
      todayBuyVal: position.todayBuyVal,
      todaySellQty: position.todaySellQty,
      todaySellVal: position.todaySellVal,
      todayTrdVal: position.todayTrdVal,
    };

    // DEBUG: Log what we're returning
    if (Math.random() < 0.2) { // Log ~20% of positions
      this.logger.debug(
        `[RETURN] ${symbol}: BrokerPosition.todayPlVal=${brokerPosition.todayPlVal} ` +
        `(type=${typeof brokerPosition.todayPlVal}, undefined=${brokerPosition.todayPlVal === undefined})`
      );
    }

    return brokerPosition;
  }
}
