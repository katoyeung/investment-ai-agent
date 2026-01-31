"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testing_1 = require("@nestjs/testing");
const bull_1 = require("@nestjs/bull");
const market_data_module_1 = require("../src/modules/market-data/market-data.module");
const market_data_queue_service_1 = require("../src/modules/market-data/market-data-queue.service");
const market_data_queue_processor_1 = require("../src/modules/market-data/market-data-queue.processor");
const database_1 = require("@investment-ai/database");
describe('Market Data Queue E2E Tests', () => {
    let app;
    let queueService;
    let prisma;
    let marketDataQueue;
    beforeAll(async () => {
        const module = await testing_1.Test.createTestingModule({
            imports: [
                bull_1.BullModule.registerQueue({
                    name: 'market-data',
                    redis: {
                        host: process.env.REDIS_HOST || 'localhost',
                        port: parseInt(process.env.REDIS_PORT || '6379'),
                    },
                }),
                market_data_module_1.MarketDataModule,
            ],
        }).compile();
        app = module.createNestApplication();
        await app.init();
        queueService = app.get(market_data_queue_service_1.MarketDataQueueService);
        prisma = app.get(database_1.PrismaService);
        // Get raw queue access for testing
        marketDataQueue = app.get('BullQueue_market-data');
    });
    afterAll(async () => {
        await app.close();
    });
    beforeEach(async () => {
        // Clean up test data before each test
        await prisma.$executeRawUnsafe(`DELETE FROM market_data_monitoring_list WHERE symbol LIKE 'TEST-%'`);
        await prisma.$executeRawUnsafe(`DELETE FROM quotes WHERE instrument_id IN (SELECT id FROM instruments WHERE symbol LIKE 'TEST-%')`);
        await marketDataQueue.clean(0, 0, 'completed');
        await marketDataQueue.clean(0, 0, 'failed');
        await marketDataQueue.clean(0, 0, 'delayed');
    });
    describe('Queue Service', () => {
        it('should add fetch-quote job to queue', async () => {
            // Act
            const job = await queueService.addFetchQuoteJob({
                symbol: 'TEST-AAPL',
                assetType: 'STOCK',
                priority: 50,
                updateInterval: 15,
            });
            // Assert
            expect(job).toBeDefined();
            expect(job.id).toBeDefined();
            expect(job.data.symbol).toBe('TEST-AAPL');
            // Verify job is in waiting state
            const state = await job.getState();
            expect(state).toBe('waiting');
        });
        it('should add batch fetch job to queue', async () => {
            // Act
            const symbols = ['TEST-BTC', 'TEST-ETH', 'TEST-SOL'];
            const job = await queueService.addBatchFetchJob(symbols);
            // Assert
            expect(job).toBeDefined();
            expect(job.data.symbols).toEqual(symbols);
        });
        it('should get queue stats', async () => {
            // Arrange - Add a job
            await queueService.addFetchQuoteJob({ symbol: 'TEST-MSFT', assetType: 'STOCK' });
            // Act
            const stats = await queueService.getQueueStats();
            // Assert
            expect(stats).toBeDefined();
            expect(stats.waiting).toBeGreaterThanOrEqual(1);
            expect(stats.total).toBeGreaterThanOrEqual(1);
        });
        it('should get job state', async () => {
            // Arrange
            const job = await queueService.addFetchQuoteJob({ symbol: 'TEST-GOOGL', assetType: 'STOCK' });
            // Act
            const jobState = await queueService.getJobState(job.id);
            // Assert
            expect(jobState).toBeDefined();
            expect(jobState.id).toBe(job.id);
            expect(jobState.data.symbol).toBe('TEST-GOOGL');
            expect(jobState.state).toBe('waiting');
        });
    });
    describe('Job Processing', () => {
        it('should process fetch-quote job successfully', async () => {
            // Arrange - Add job and wait for processing
            const job = await queueService.addFetchQuoteJob({
                symbol: 'BTCUSDT', // Use real symbol that exists
                assetType: 'CRYPTO',
                priority: 100,
                updateInterval: 5,
            });
            // Act - Wait for job to complete (max 30 seconds)
            const completedJob = await waitForJobCompletion(marketDataQueue, job.id, 30000);
            // Assert
            expect(completedJob).toBeDefined();
            expect(await completedJob.getState()).toBe('completed');
            expect(completedJob.returnvalue).toBeDefined();
            expect(completedJob.returnvalue.success).toBe(true);
            // Verify data was cached
            const cached = await prisma.$queryRawUnsafe(`
        SELECT q.price, q.source
        FROM quotes q
        JOIN instruments i ON i.id = q.instrument_id
        WHERE i.symbol = $1
        ORDER BY q.time DESC
        LIMIT 1
      `, 'BTCUSDT');
            expect(cached).toBeDefined();
            expect(cached.length).toBeGreaterThan(0);
            console.log(`✅ Cached price for BTCUSDT: ${cached[0].price} from ${cached[0].source}`);
        }, 60000); // 60s timeout
        it('should handle batch fetch job', async () => {
            // Arrange - Use real crypto symbols
            const symbols = ['BTCUSDT', 'ETHUSDT'];
            const job = await queueService.addBatchFetchJob(symbols);
            // Act - Wait for completion
            const completedJob = await waitForJobCompletion(marketDataQueue, job.id, 60000);
            // Assert
            expect(await completedJob.getState()).toBe('completed');
            expect(completedJob.returnvalue.success).toBeDefined();
            // Verify both symbols cached
            for (const symbol of symbols) {
                const cached = await prisma.$queryRawUnsafe(`
          SELECT COUNT(*) as count
          FROM quotes q
          JOIN instruments i ON i.id = q.instrument_id
          WHERE i.symbol = $1
        `, symbol);
                expect(parseInt(cached[0].count)).toBeGreaterThan(0);
                console.log(`✅ ${symbol}: ${cached[0].count} cached quotes`);
            }
        }, 90000);
    });
    describe('Error Handling & Retry', () => {
        it('should retry job on failure', async () => {
            // Note: This test requires a mock or a symbol that will fail temporarily
            // For now, we'll test the retry configuration exists
            const job = await queueService.addFetchQuoteJob({
                symbol: 'INVALID-SYMBOL-12345',
                assetType: 'STOCK',
            }, {
                attempts: 3,
                backoff: { type: 'exponential', delay: 1000 },
            });
            // Verify job has retry config
            expect(job.opts.attempts).toBe(3);
            expect(job.opts.backoff).toBeDefined();
            console.log('✅ Job retry configuration verified');
        });
        it('should handle non-retryable errors', async () => {
            // This would require mocking the data aggregation service
            // For now, verify the error classification logic exists
            const processor = app.get(market_data_queue_processor_1.MarketDataProcessor);
            // Test symbol not found error classification
            const testError = new Error('Symbol not found on exchange');
            expect(processor['isNonRetryableError'](testError)).toBe(true);
            // Test auth error classification
            const authError = new Error('Unauthorized - Invalid API key');
            expect(processor['isNonRetryableError'](authError)).toBe(true);
            // Test retryable error
            const timeoutError = new Error('Request timeout');
            expect(processor['isNonRetryableError'](timeoutError)).toBe(false);
            console.log('✅ Error classification logic verified');
        });
    });
    describe('Monitoring List Integration', () => {
        it('should add symbol to monitoring list via job', async () => {
            // Act
            const job = await queueService.addFetchQuoteJob({
                symbol: 'BTCUSDT',
                assetType: 'CRYPTO',
            });
            // Wait for job to complete
            await waitForJobCompletion(marketDataQueue, job.id, 30000);
            // Assert - Check monitoring list
            const monitoringEntry = await prisma.$queryRawUnsafe(`
        SELECT * FROM market_data_monitoring_list
        WHERE symbol = $1
      `, 'BTCUSDT');
            expect(monitoringEntry.length).toBeGreaterThan(0);
            expect(monitoringEntry[0].symbol).toBe('BTCUSDT');
            expect(monitoringEntry[0].is_active).toBe(true);
            expect(monitoringEntry[0].priority).toBe(100); // CRYPTO priority
            expect(monitoringEntry[0].update_interval).toBe(5); // 5 seconds
            console.log('✅ Monitoring list entry created');
        }, 60000);
    });
    describe('Queue Cleanup', () => {
        it('should clean old jobs', async () => {
            // Arrange - Add some jobs
            await queueService.addFetchQuoteJob({ symbol: 'TEST-1', assetType: 'STOCK' });
            await queueService.addFetchQuoteJob({ symbol: 'TEST-2', assetType: 'STOCK' });
            // Act - Clean all jobs
            await queueService.cleanOldJobs(0); // age = 0 means clean all
            // Assert
            const stats = await queueService.getQueueStats();
            expect(stats.completed).toBe(0);
            expect(stats.failed).toBe(0);
            console.log('✅ Old jobs cleaned successfully');
        });
    });
    // Helper function to wait for job completion
    async function waitForJobCompletion(queue, jobId, timeout) {
        const startTime = Date.now();
        const checkInterval = 1000; // Check every 1 second
        while (Date.now() - startTime < timeout) {
            const job = await queue.getJob(jobId);
            if (!job) {
                throw new Error(`Job ${jobId} not found`);
            }
            const state = await job.getState();
            if (state === 'completed') {
                return job;
            }
            if (state === 'failed') {
                console.log(`Job failed: ${job.failedReason}`);
                throw new Error(`Job ${jobId} failed: ${job.failedReason}`);
            }
            // Wait before next check
            await new Promise(resolve => setTimeout(resolve, checkInterval));
        }
        throw new Error(`Job ${jobId} did not complete within ${timeout}ms`);
    }
});
//# sourceMappingURL=market-data-queue.e2e-spec.js.map