import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { createCacheRedisConfig } from './cache.config';

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private readonly ttlSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.ttlSeconds = parseInt(
      this.configService.get<string>('CACHE_TTL_SECONDS', '65'),
      10,
    );
  }

  async onModuleInit() {
    try {
      const config = createCacheRedisConfig();
      const redis = new Redis(config);
      this.redis = redis;
      
      redis.on('connect', () => {
        this.logger.log('Connected to Redis cache');
      });

      redis.on('ready', () => {
        this.logger.log('Redis cache is ready');
      });

      redis.on('error', (err) => {
        this.logger.error(`Redis cache error: ${err.message}`, err.stack);
      });

      redis.on('close', () => {
        this.logger.warn('Redis cache connection closed');
      });

      // Wait for Redis to be ready before testing connection
      // This prevents errors when Redis is still connecting
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Redis connection timeout after 10 seconds'));
        }, 10000);

        if (redis.status === 'ready') {
          clearTimeout(timeout);
          resolve();
        } else {
          redis.once('ready', () => {
            clearTimeout(timeout);
            resolve();
          });
          redis.once('error', (err) => {
            clearTimeout(timeout);
            reject(err);
          });
        }
      });

      // Test connection with ping
      await redis.ping();
      this.logger.log(`Redis cache initialized with TTL: ${this.ttlSeconds}s`);
    } catch (error) {
      this.logger.error(
        `Failed to connect to Redis cache: ${error.message}`,
        error.stack,
      );
      // Don't set redis to null immediately - allow retry strategy to work
      // The service methods already handle null redis gracefully
      this.redis = null;
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit();
      this.logger.log('Redis cache connection closed');
    }
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    if (!this.redis) {
      this.logger.debug(`Cache miss (Redis unavailable): ${key}`);
      return null;
    }

    try {
      const value = await this.redis.get(key);
      if (value === null) {
        this.logger.debug(`Cache miss: ${key}`);
        return null;
      }

      this.logger.debug(`Cache hit: ${key}`);
      return JSON.parse(value) as T;
    } catch (error) {
      this.logger.error(
        `Error getting cache key ${key}: ${error.message}`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Set value in cache with TTL
   */
  async set(key: string, value: any): Promise<boolean> {
    if (!this.redis) {
      this.logger.debug(`Cache set skipped (Redis unavailable): ${key}`);
      return false;
    }

    try {
      const serialized = JSON.stringify(value);
      await this.redis.setex(key, this.ttlSeconds, serialized);
      this.logger.debug(`Cache set: ${key} (TTL: ${this.ttlSeconds}s)`);
      return true;
    } catch (error) {
      this.logger.error(
        `Error setting cache key ${key}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Delete value from cache
   */
  async delete(key: string): Promise<boolean> {
    if (!this.redis) {
      return false;
    }

    try {
      await this.redis.del(key);
      this.logger.debug(`Cache deleted: ${key}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Error deleting cache key ${key}: ${error.message}`,
        error.stack,
      );
      return false;
    }
  }

  /**
   * Check if Redis is available
   */
  isAvailable(): boolean {
    return this.redis !== null && this.redis.status === 'ready';
  }

  /**
   * Get TTL for a key
   */
  async getTtl(key: string): Promise<number> {
    if (!this.redis) {
      return -1;
    }

    try {
      return await this.redis.ttl(key);
    } catch (error) {
      this.logger.error(
        `Error getting TTL for key ${key}: ${error.message}`,
        error.stack,
      );
      return -1;
    }
  }
}
