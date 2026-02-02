import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { CacheService, CacheInterceptor } from '../interceptors/cache.interceptor';
import { CACHE_TTL } from '../decorators/cache.decorator';

describe('CacheService', () => {
  let cacheService: CacheService;

  beforeEach(() => {
    cacheService = new CacheService();
  });

  describe('basic operations', () => {
    test('should set and get values', () => {
      cacheService.set('test-key', { data: 'test' }, 60);
      const result = cacheService.get('test-key');

      expect(result).toEqual({ data: 'test' });
    });

    test('should return null for non-existent keys', () => {
      const result = cacheService.get('non-existent');

      expect(result).toBeNull();
    });

    test('should delete values', () => {
      cacheService.set('test-key', { data: 'test' }, 60);
      cacheService.delete('test-key');

      const result = cacheService.get('test-key');
      expect(result).toBeNull();
    });

    test('should check if key exists', () => {
      cacheService.set('test-key', { data: 'test' }, 60);

      expect(cacheService.has('test-key')).toBe(true);
      expect(cacheService.has('non-existent')).toBe(false);
    });

    test('should clear all cache', () => {
      cacheService.set('key1', { data: '1' }, 60);
      cacheService.set('key2', { data: '2' }, 60);

      cacheService.clear();

      expect(cacheService.has('key1')).toBe(false);
      expect(cacheService.has('key2')).toBe(false);
    });
  });

  describe('TTL (Time To Live)', () => {
    test('should expire entries after TTL', async () => {
      cacheService.set('test-key', { data: 'test' }, 1); // 1 second

      // Should exist immediately
      expect(cacheService.has('test-key')).toBe(true);

      // Wait for expiration
      await new Promise((resolve) => setTimeout(resolve, 1100));

      expect(cacheService.has('test-key')).toBe(false);
      expect(cacheService.get('test-key')).toBeNull();
    });

    test('should not expire before TTL', async () => {
      cacheService.set('test-key', { data: 'test' }, 5); // 5 seconds

      await new Promise((resolve) => setTimeout(resolve, 1000));

      expect(cacheService.has('test-key')).toBe(true);
      expect(cacheService.get('test-key')).toEqual({ data: 'test' });
    });

    test('should handle zero TTL (immediate expiration)', () => {
      cacheService.set('test-key', { data: 'test' }, 0);

      // With 0 TTL, should be expired immediately
      const result = cacheService.get('test-key');
      expect(result).toBeNull();
    });
  });

  describe('getOrSet()', () => {
    test('should return cached value if exists', async () => {
      cacheService.set('test-key', { data: 'cached' }, 60);

      const factory = async () => ({ data: 'new' });
      const result = await cacheService.getOrSet('test-key', factory, 60);

      expect(result).toEqual({ data: 'cached' });
    });

    test('should call factory and cache result if not exists', async () => {
      const factory = async () => ({ data: 'new' });
      const result = await cacheService.getOrSet('test-key', factory, 60);

      expect(result).toEqual({ data: 'new' });
      expect(cacheService.get('test-key')).toEqual({ data: 'new' });
    });

    test('should handle factory errors', async () => {
      const factory = async () => {
        throw new Error('Factory failed');
      };

      await expect(
        cacheService.getOrSet('test-key', factory, 60)
      ).rejects.toThrow('Factory failed');

      expect(cacheService.has('test-key')).toBe(false);
    });

    test('should cache async factory results', async () => {
      let callCount = 0;
      const factory = async () => {
        callCount++;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { count: callCount };
      };

      // First call - should execute factory
      const result1 = await cacheService.getOrSet('test-key', factory, 60);
      expect(result1).toEqual({ count: 1 });

      // Second call - should use cache
      const result2 = await cacheService.getOrSet('test-key', factory, 60);
      expect(result2).toEqual({ count: 1 });
      expect(callCount).toBe(1); // Factory called only once
    });
  });

  describe('cleanup()', () => {
    test('should remove expired entries', async () => {
      cacheService.set('expired-key', { data: 'expired' }, 1);
      cacheService.set('valid-key', { data: 'valid' }, 60);

      await new Promise((resolve) => setTimeout(resolve, 1100));

      cacheService.cleanup();

      expect(cacheService.has('expired-key')).toBe(false);
      expect(cacheService.has('valid-key')).toBe(true);
    });

    test('should report cleanup stats', () => {
      const stats = cacheService.getStats();

      expect(stats).toHaveProperty('total');
      expect(stats).toHaveProperty('active');
      expect(stats).toHaveProperty('expired');
      expect(typeof stats.total).toBe('number');
      expect(typeof stats.active).toBe('number');
      expect(typeof stats.expired).toBe('number');
    });
  });

  describe('getStats()', () => {
    test('should return zero stats for empty cache', () => {
      const stats = cacheService.getStats();

      expect(stats.total).toBe(0);
      expect(stats.active).toBe(0);
      expect(stats.expired).toBe(0);
    });

    test('should count active entries', () => {
      cacheService.set('key1', { data: '1' }, 60);
      cacheService.set('key2', { data: '2' }, 60);

      const stats = cacheService.getStats();

      expect(stats.total).toBe(2);
      expect(stats.active).toBe(2);
    });

    test('should count mixed active and expired entries', async () => {
      cacheService.set('active', { data: 'active' }, 60);
      cacheService.set('expired', { data: 'expired' }, 1);

      await new Promise((resolve) => setTimeout(resolve, 1100));

      const stats = cacheService.getStats();

      expect(stats.total).toBe(2);
      expect(stats.active).toBe(1);
      expect(stats.expired).toBe(1);
    });
  });

  describe('data types', () => {
    test('should cache objects', () => {
      const obj = { id: 1, name: 'Test', nested: { value: 42 } };
      cacheService.set('obj', obj, 60);

      expect(cacheService.get('obj')).toEqual(obj);
    });

    test('should cache arrays', () => {
      const arr = [1, 2, 3, { key: 'value' }];
      cacheService.set('arr', arr, 60);

      expect(cacheService.get('arr')).toEqual(arr);
    });

    test('should cache primitives', () => {
      cacheService.set('string', 'test', 60);
      cacheService.set('number', 123, 60);
      cacheService.set('boolean', true, 60);

      expect(cacheService.get('string')).toBe('test');
      expect(cacheService.get('number')).toBe(123);
      expect(cacheService.get('boolean')).toBe(true);
    });

    test('should cache null and undefined', () => {
      cacheService.set('null', null, 60);
      cacheService.set('undefined', undefined, 60);

      expect(cacheService.get('null')).toBeNull();
      expect(cacheService.get('undefined')).toBeUndefined();
    });
  });

  describe('edge cases', () => {
    test('should handle very large data', () => {
      const largeData = {
        items: Array.from({ length: 10000 }, (_, i) => ({ id: i, data: 'test'.repeat(100) })),
      };

      cacheService.set('large', largeData, 60);
      const result = cacheService.get<any>('large');

      expect(result?.items).toHaveLength(10000);
    });

    test('should handle special characters in keys', () => {
      const specialKeys = [
        'key:with:colons',
        'key/with/slashes',
        'key-with-dashes',
        'key_with_underscores',
        'key.with.dots',
        'key with spaces',
        'key:with:everything/here-123',
      ];

      specialKeys.forEach((key) => {
        cacheService.set(key, { key }, 60);
        expect(cacheService.get(key)).toEqual({ key });
      });
    });

    test('should handle unicode in keys and data', () => {
      cacheService.set('unicode-🚀', { text: 'Hello 世界 🌍' }, 60);

      expect(cacheService.get('unicode-🚀')).toEqual({ text: 'Hello 世界 🌍' });
    });

    test('should handle concurrent operations', async () => {
      const promises = Array.from({ length: 100 }, async (_, i) => {
        await cacheService.getOrSet(`key-${i}`, async () => ({ value: i }), 60);
      });

      await Promise.all(promises);

      expect(cacheService.getStats().active).toBe(100);
    });
  });

  describe('CacheInterceptor', () => {
    test('should have in-memory cache storage', () => {
      const reflectorMock: any = {
        get: jest.fn(),
        getAllAndMerge: jest.fn(),
      };
      const interceptor = new CacheInterceptor(reflectorMock);

      expect(interceptor).toBeDefined();
      expect(typeof interceptor.clearAll).toBe('function');
      expect(typeof interceptor.clearPattern).toBe('function');
    });
  });
});

describe('CACHE_TTL constants', () => {
  test('should have predefined TTL values', () => {
    expect(CACHE_TTL.MINUTE).toBe(60);
    expect(CACHE_TTL.FIVE_MINUTES).toBe(300);
    expect(CACHE_TTL.FIFTEEN_MINUTES).toBe(900);
    expect(CACHE_TTL.HOUR).toBe(3600);
    expect(CACHE_TTL.SIX_HOURS).toBe(21600);
    expect(CACHE_TTL.DAY).toBe(86400);
    expect(CACHE_TTL.WEEK).toBe(604800);
  });

  test('should provide convenient caching durations', () => {
    const cacheService = new CacheService();

    // Test each TTL constant
    cacheService.set('minute', 'data', CACHE_TTL.MINUTE);
    cacheService.set('five_minutes', 'data', CACHE_TTL.FIVE_MINUTES);
    cacheService.set('hour', 'data', CACHE_TTL.HOUR);
    cacheService.set('day', 'data', CACHE_TTL.DAY);

    expect(cacheService.getStats().active).toBe(4);
  });
});
