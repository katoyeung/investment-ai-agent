import { Test, TestingModule } from '@nestjs/testing';
import { BullModule } from '@nestjs/bull';
import { HttpModule } from '@nestjs/axios';
import { MarketDataQueueService } from '../src/modules/market-data/market-data-queue.service';
import { DataAggregationService } from '../src/modules/market-data/data-aggregation.service';
import { PrismaService } from '@investment-ai/database';
import { MarketDataProcessor } from '../src/modules/market-data/market-data-queue.processor';

// Mock PrismaService
@Injectable()
class MockPrismaService {
  async queryRaw() {
    return [];
  }
  async $queryRawUnsafe() {
    return [];
  }
  async $executeRawUnsafe() {
    return 1;
  }
}

describe('MarketDataQueueService Unit Tests', () => {
  let service: MarketDataQueueService;
  let queue: any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        BullModule.registerQueue({
          name: 'market-data',
          redis: {
            host: 'localhost',
            port: 6379,
          },
        }),
      ],
      providers: [
        MarketDataQueueService,
      ],
    }).compile();

    service = module.get<MarketDataQueueService>(MarketDataQueueService);
    queue = module.get('BullQueue_market-data');
  });

  afterEach(async () => {
    await queue.close();
  });

  describe('addFetchQuoteJob', () => {
    it('should create job with correct options', async () => {
      // Act
      const job = await service.addFetchQuoteJob({
        symbol: 'BTCUSDT',
        assetType: 'CRYPTO',
      });

      // Assert
      expect(job).toBeDefined();
      expect(job.id).toBeDefined();
      expect(job.name).toBe('fetch-quote');
      expect(job.data.symbol).toBe('BTCUSDT');
      expect(job.opts.attempts).toBe(3);
      expect(job.opts.timeout).toBe(30000);
      expect(job.opts.priority).toBe(10);
    });

    it('should handle custom options', async () => {
      // Act
      const job = await service.addFetchQuoteJob(
        { symbol: 'ETHUSDT', assetType: 'CRYPTO' },
        { attempts: 5, priority: 20 }
      );

      // Assert
      expect(job.opts.attempts).toBe(5);
      expect(job.opts.priority).toBe(20);
    });
  });

  describe('addBatchFetchJob', () => {
    it('should create batch job', async () => {
      // Act
      const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
      const job = await service.addBatchFetchJob(symbols);

      // Assert
      expect(job.name).toBe('fetch-batch-quotes');
      expect(job.data.symbols).toEqual(symbols);
      expect(job.opts.attempts).toBe(2);
      expect(job.opts.priority).toBe(5); // Lower priority for scheduled jobs
    });
  });

  describe('getJobState', () => {
    it('should return job state', async () => {
      // Arrange
      const job = await service.addFetchQuoteJob({
        symbol: 'BTCUSDT',
        assetType: 'CRYPTO',
      });

      // Act
      const jobState = await service.getJobState(job.id);

      // Assert
      expect(jobState).toBeDefined();
      expect(jobState.id).toBe(job.id);
      expect(jobState.name).toBe('fetch-quote');
      expect(jobState.data).toEqual({ symbol: 'BTCUSDT', assetType: 'CRYPTO', priority: 100, updateInterval: 5 });
    });
  });

  describe('getQueueStats', () => {
    it('should return queue statistics', async () => {
      // Act
      const stats = await service.getQueueStats();

      // Assert
      expect(stats).toHaveProperty('waiting');
      expect(stats).toHaveProperty('active');
      expect(stats).toHaveProperty('completed');
      expect(stats).toHaveProperty('failed');
      expect(stats).toHaveProperty('delayed');
      expect(stats).toHaveProperty('total');
    });
  });
});

describe('MarketDataProcessor Unit Tests', () => {
  let processor: MarketDataProcessor;
  let mockDataAggregation: any;

  beforeEach(async () => {
    mockDataAggregation = {
      getQuote: jest.fn(),
      getFromCache: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MarketDataProcessor,
        { provide: DataAggregationService, useValue: mockDataAggregation },
        { provide: PrismaService, useClass: MockPrismaService },
      ],
    }).compile();

    processor = module.get<MarketDataProcessor>(MarketDataProcessor);
  });

  describe('isNonRetryableError', () => {
    it('should return true for symbol not found error', () => {
      // Act
      const result = processor['isNonRetryableError'](
        new Error('Symbol not found on exchange')
      );

      // Assert
      expect(result).toBe(true);
    });

    it('should return true for no data available error', () => {
      // Act
      const result = processor['isNonRetryableError'](
        new Error('No data available for INVALID')
      );

      // Assert
      expect(result).toBe(true);
    });

    it('should return true for authentication errors', () => {
      // Act
      const result = processor['isNonRetryableError'](
        new Error('Unauthorized - Invalid API key')
      );

      // Assert
      expect(result).toBe(true);
    });

    it('should return false for retryable errors', () => {
      // Arrange
      const retryableErrors = [
        new Error('Request timeout'),
        new Error('503 Service Unavailable'),
        new Error('429 Too Many Requests'),
        new Error('ETIMEDOUT'),
      ];

      // Act & Assert
      retryableErrors.forEach(error => {
        const result = processor['isNonRetryableError'](error);
        expect(result).toBe(false);
      });
    });
  });

  describe('getPriority', () => {
    it('should return correct priority for each asset type', () => {
      // Arrange & Act & Assert
      expect(processor['getPriority']('CRYPTO')).toBe(100);
      expect(processor['getPriority']('FUTURE')).toBe(90);
      expect(processor['getPriority']('MARGIN')).toBe(85);
      expect(processor['getPriority']('STOCK')).toBe(50);
      expect(processor['getPriority']('ETF')).toBe(50);
      expect(processor['getPriority']('FOREX')).toBe(20);
      expect(processor['getPriority']('MUTUAL_FUND')).toBe(10);
    });
  });

  describe('getUpdateInterval', () => {
    it('should return correct update interval for each asset type', () => {
      // Arrange & Act & Assert
      expect(processor['getUpdateInterval']('CRYPTO')).toBe(5);
      expect(processor['getUpdateInterval']('FUTURE')).toBe(5);
      expect(processor['getUpdateInterval']('STOCK')).toBe(15);
      expect(processor['getUpdateInterval']('ETF')).toBe(15);
      expect(processor['getUpdateInterval']('FOREX')).toBe(60);
      expect(processor['getUpdateInterval']('MUTUAL_FUND')).toBe(300);
    });
  });

  describe('getDefaultExchange', () => {
    it('should return correct exchange for each asset type', () => {
      // Arrange & Act & Assert
      expect(processor['getDefaultExchange']('CRYPTO')).toBe('binance');
      expect(processor['getDefaultExchange']('STOCK')).toBe('NASDAQ');
      expect(processor['getDefaultExchange']('ETF')).toBe('NASDAQ');
      expect(processor['getDefaultExchange']('FOREX')).toBe('FOREX');
      expect(processor['getDefaultExchange']('FUTURE')).toBe('CME');
    });
  });
});
