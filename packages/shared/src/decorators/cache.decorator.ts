import { SetMetadata } from '@nestjs/common';

/**
 * Cache TTL constants (in seconds)
 */
export const CACHE_TTL = {
  MINUTE: 60,
  FIVE_MINUTES: 300,
  FIFTEEN_MINUTES: 900,
  HOUR: 3600,
  SIX_HOURS: 21600,
  DAY: 86400,
  WEEK: 604800,
};

/**
 * Cache key metadata key
 */
export const CACHE_KEY_METADATA = 'cache_key';
export const CACHE_TTL_METADATA = 'cache_ttl';

/**
 * Decorator to mark a method for caching
 * @param key - Cache key (can include placeholders like :id)
 * @param ttl - Time to live in seconds (default: 5 minutes)
 *
 * @example
 * @Cacheable('user:id', 3600)
 * async getUser(id: string) {
 *   return this.userRepository.findById(id);
 * }
 */
export const Cacheable = (key: string, ttl: number = CACHE_TTL.FIVE_MINUTES) =>
  SetMetadata(CACHE_KEY_METADATA, { key, ttl });

/**
 * Decorator to mark a method for cache invalidation
 * @param pattern - Cache key pattern to invalidate (supports wildcards)
 *
 * @example
 * @CacheInvalidate('user:*')
 * async updateUser(id: string, data: UpdateUserDto) {
 *   return this.userRepository.update(id, data);
 * }
 */
export const CacheInvalidate = (pattern: string) =>
  SetMetadata('cache_invalidate', pattern);

/**
 * Decorator to skip caching for this method
 */
export const CacheSkip = () => SetMetadata('cache_skip', true);
