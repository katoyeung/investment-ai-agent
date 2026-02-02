import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, of, tap } from 'rxjs';
import { Reflector } from '@nestjs/core';
import { CACHE_KEY_METADATA } from '../decorators/cache.decorator';

/**
 * Redis-backed cache interceptor
 * Automatically caches method results based on @Cacheable decorator
 */
@Injectable()
export class CacheInterceptor<T> implements NestInterceptor<T, T> {
  private readonly logger = new Logger(CacheInterceptor.name);
  private readonly cache = new Map<string, { data: any; expiry: number }>();

  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<T> {
    // Check if caching is enabled for this method
    const cacheMetadata = this.reflector.get(CACHE_KEY_METADATA, context.getHandler());

    if (!cacheMetadata) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();
    const { key: keyPattern, ttl } = cacheMetadata;

    // Generate cache key from pattern and request parameters
    const cacheKey = this.generateCacheKey(keyPattern, request);

    // Check if cached data exists and is not expired
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      this.logger.debug(`Cache hit: ${cacheKey}`);
      return of(cached.data);
    }

    this.logger.debug(`Cache miss: ${cacheKey}`);

    // Execute the method and cache the result
    return next.handle().pipe(
      tap((data) => {
        const expiry = Date.now() + ttl * 1000;
        this.cache.set(cacheKey, { data, expiry });

        // Clean up old entries periodically
        this.cleanup();

        this.logger.debug(`Cached: ${cacheKey} (TTL: ${ttl}s)`);
      })
    );
  }

  /**
   * Generate cache key from pattern and request parameters
   */
  private generateCacheKey(pattern: string, request: any): string {
    let key = pattern;

    // Replace :id with actual ID
    if (key.includes(':id') && request.params?.id) {
      key = key.replace(':id', request.params.id);
    }

    // Replace :symbol with actual symbol
    if (key.includes(':symbol') && request.params?.symbol) {
      key = key.replace(':symbol', request.params.symbol);
    }

    // Replace query params
    if (request.query && Object.keys(request.query).length > 0) {
      const queryString = JSON.stringify(request.query);
      key = `${key}:${queryString}`;
    }

    // Add class/method name if pattern is just '*'
    if (key === '*') {
      key = `${request.route?.path || 'unknown'}:${request.method}`;
    }

    return key;
  }

  /**
   * Clean up expired cache entries
   */
  private cleanup() {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, value] of this.cache.entries()) {
      if (value.expiry <= now) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`Cleaned up ${cleaned} expired cache entries`);
    }
  }

  /**
   * Clear all cache entries
   */
  clearAll() {
    this.cache.clear();
    this.logger.log('Cache cleared');
  }

  /**
   * Clear cache entries matching a pattern
   */
  clearPattern(pattern: string) {
    let cleared = 0;

    for (const key of this.cache.keys()) {
      if (this.matchPattern(key, pattern)) {
        this.cache.delete(key);
        cleared++;
      }
    }

    this.logger.log(`Cleared ${cleared} entries matching pattern: ${pattern}`);
  }

  /**
   * Check if a key matches a pattern (supports * wildcard)
   */
  private matchPattern(key: string, pattern: string): boolean {
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    return regex.test(key);
  }
}

/**
 * Simple in-memory cache service for manual caching
 * Use this when you need more control than the interceptor provides
 */
@Injectable()
export class CacheService {
  private readonly cache = new Map<string, { data: any; expiry: number }>();
  private readonly logger = new Logger(CacheService.name);

  /**
   * Get a value from cache
   */
  get<T>(key: string): T | null {
    const cached = this.cache.get(key);

    if (!cached) {
      return null;
    }

    if (cached.expiry < Date.now()) {
      this.cache.delete(key);
      return null;
    }

    return cached.data as T;
  }

  /**
   * Set a value in cache
   */
  set(key: string, data: any, ttl: number = 300): void {
    // Treat ttl <= 0 as already expired
    if (ttl <= 0) {
      this.cache.set(key, { data, expiry: 0 });
      this.logger.debug(`Cached: ${key} (TTL: ${ttl}s - expired immediately)`);
      return;
    }
    const expiry = Date.now() + ttl * 1000;
    this.cache.set(key, { data, expiry });
    this.logger.debug(`Cached: ${key} (TTL: ${ttl}s)`);
  }

  /**
   * Delete a key from cache
   */
  delete(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Check if a key exists and is not expired
   */
  has(key: string): boolean {
    const cached = this.cache.get(key);
    return cached !== undefined && cached.expiry > Date.now();
  }

  /**
   * Clear all cache
   */
  clear(): void {
    this.cache.clear();
    this.logger.log('Cache cleared');
  }

  /**
   * Get or set pattern - get from cache or compute and cache
   */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttl: number = 300
  ): Promise<T> {
    const cached = this.get<T>(key);

    if (cached !== null) {
      return cached;
    }

    const data = await factory();
    this.set(key, data, ttl);

    return data;
  }

  /**
   * Clean up expired entries
   */
  cleanup(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, value] of this.cache.entries()) {
      if (value.expiry <= now) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`Cleaned up ${cleaned} expired cache entries`);
    }
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const now = Date.now();
    let expired = 0;
    let active = 0;

    for (const [, value] of this.cache.entries()) {
      if (value.expiry <= now) {
        expired++;
      } else {
        active++;
      }
    }

    return {
      total: this.cache.size,
      active,
      expired,
    };
  }
}
