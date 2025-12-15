import { RedisOptions } from 'ioredis';

/**
 * Creates Redis configuration for cache service
 * This is a dedicated Redis connection separate from BullMQ Redis/Sentinel
 */
export function createCacheRedisConfig(): RedisOptions {
  const host = process.env.REDIS_CACHE_HOST || 'redis-cache';
  const port = parseInt(process.env.REDIS_CACHE_PORT || '6379', 10);

  const redisConfig: RedisOptions = {
    host,
    port,
    retryStrategy: (times: number) => {
      // Exponential backoff: min 1s, max 20s
      const delay = Math.max(Math.min(Math.exp(times), 20000), 1000);
      return delay;
    },
    maxRetriesPerRequest: null,
    enableOfflineQueue: true, // Queue commands when disconnected to allow graceful startup
    lazyConnect: false, // Connect immediately
    enableReadyCheck: true,
    reconnectOnError: (err: Error) => {
      // Reconnect on connection errors
      const targetError = 'READONLY';
      if (err.message.includes(targetError)) {
        return true;
      }
      return false;
    },
  };

  return redisConfig;
}
