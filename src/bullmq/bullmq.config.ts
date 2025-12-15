import { RedisOptions } from 'ioredis';

/**
 * Creates Redis Sentinel configuration
 * This project always uses Redis Sentinel
 */
export function createRedisConfig(): RedisOptions {
  const sentinelHosts =
    process.env.REDIS_SENTINEL_HOSTS ||
    'redis-sentinel-1:26379,redis-sentinel-2:26379,redis-sentinel-3:26379';
  const sentinelMasterName =
    process.env.REDIS_SENTINEL_MASTER_NAME || 'mymaster';

  const sentinels = sentinelHosts.split(',').map((hostPort) => {
    const [host, port] = hostPort.trim().split(':');
    return {
      host: host || 'localhost',
      port: parseInt(port || '26379', 10),
    };
  });

  const redisConfig: RedisOptions = {
    sentinels: sentinels,
    name: sentinelMasterName,
    retryStrategy: (times: number) => {
      // Exponential backoff: min 1s, max 20s (BullMQ recommended)
      // This prevents rapid reconnection attempts that can cause issues
      const delay = Math.max(Math.min(Math.exp(times), 20000), 1000);
      return delay;
    },
    maxRetriesPerRequest: null,
    enableOfflineQueue: true, // Required for Workers: queues commands during disconnection to allow proper reconnection
    lazyConnect: false,
    sentinelRetryStrategy: (times: number) => {
      // Exponential backoff for sentinel reconnection: min 1s, max 20s
      const delay = Math.max(Math.min(Math.exp(times), 20000), 1000);
      return delay;
    },
    enableReadyCheck: true,
    reconnectOnError: (err: Error) => {
      // Reconnect on connection errors
      const targetError = 'READONLY';
      if (err.message.includes(targetError)) {
        return true; // Reconnect when Redis is in readonly mode
      }
      return false; // Let ioredis handle other errors
    },
  };

  return redisConfig;
}

