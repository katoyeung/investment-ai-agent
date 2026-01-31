"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
const testing_1 = require("@nestjs/testing");
const bull_1 = require("@nestjs/bull");
const market_data_queue_service_1 = require("../src/modules/market-data/market-data-queue.service");
const data_aggregation_service_1 = require("../src/modules/market-data/data-aggregation.service");
const database_1 = require("@investment-ai/database");
const market_data_queue_processor_1 = require("../src/modules/market-data/market-data-queue.processor");
// Mock PrismaService
let MockPrismaService = class MockPrismaService {
    async queryRaw() {
        return [];
    }
    async $queryRawUnsafe() {
        return [];
    }
    async $executeRawUnsafe() {
        return 1;
    }
};
MockPrismaService = __decorate([
    Injectable()
], MockPrismaService);
describe('MarketDataQueueService Unit Tests', () => {
    let service;
    let queue;
    beforeEach(async () => {
        const module = await testing_1.Test.createTestingModule({
            imports: [
                bull_1.BullModule.registerQueue({
                    name: 'market-data',
                    redis: {
                        host: 'localhost',
                        port: 6379,
                    },
                }),
            ],
            providers: [
                market_data_queue_service_1.MarketDataQueueService,
            ],
        }).compile();
        service = module.get(market_data_queue_service_1.MarketDataQueueService);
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
            const job = await service.addFetchQuoteJob({ symbol: 'ETHUSDT', assetType: 'CRYPTO' }, { attempts: 5, priority: 20 });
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
    let processor;
    let mockDataAggregation;
    beforeEach(async () => {
        mockDataAggregation = {
            getQuote: jest.fn(),
            getFromCache: jest.fn(),
        };
        const module = await testing_1.Test.createTestingModule({
            providers: [
                market_data_queue_processor_1.MarketDataProcessor,
                { provide: data_aggregation_service_1.DataAggregationService, useValue: mockDataAggregation },
                { provide: database_1.PrismaService, useClass: MockPrismaService },
            ],
        }).compile();
        processor = module.get(market_data_queue_processor_1.MarketDataProcessor);
    });
    describe('isNonRetryableError', () => {
        it('should return true for symbol not found error', () => {
            // Act
            const result = processor['isNonRetryableError'](new Error('Symbol not found on exchange'));
            // Assert
            expect(result).toBe(true);
        });
        it('should return true for no data available error', () => {
            // Act
            const result = processor['isNonRetryableError'](new Error('No data available for INVALID'));
            // Assert
            expect(result).toBe(true);
        });
        it('should return true for authentication errors', () => {
            // Act
            const result = processor['isNonRetryableError'](new Error('Unauthorized - Invalid API key'));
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
//# sourceMappingURL=market-data-queue.unit-spec.js.map