import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import { CarValidationService, CarValidationError } from '../car/car-validation.service';
import { CarService } from '../car/car.service';
import { CreateCarDto } from '../car/dto/create-car.dto';
import { Car } from './interfaces/car-job.interface';
import { createRedisConfig } from './bullmq.config';

@Injectable()
export class BullMQService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BullMQService.name);
  private worker: Worker | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;
  private isReconnecting = false;
  private readonly RECONNECT_DELAY_MS = 5000; // 5 seconds
  private readonly MAX_RECONNECT_ATTEMPTS = 10;
  private reconnectAttempts = 0;

  constructor(
    private readonly carValidationService: CarValidationService,
    private readonly carService: CarService,
  ) {}

  onModuleInit() {
    // Start worker asynchronously to not block application startup
    this.startWorkerWithRetry();
  }

  async onModuleDestroy() {
    this.isShuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    await this.stopWorker();
  }

  private startWorkerWithRetry() {
    if (this.isShuttingDown || this.isReconnecting) {
      return;
    }

    this.isReconnecting = true;
    try {
      this.startWorker();
      this.reconnectAttempts = 0; // Reset on successful connection
      this.isReconnecting = false;
    } catch (error) {
      this.isReconnecting = false;
      this.logger.error(
        `Failed to start BullMQ Worker: ${error.message}`,
        error.stack,
      );
      this.scheduleReconnect();
    }
  }

  private startWorker() {
    const queueName = 'car-seeder-queue';
    const sentinelHosts =
      process.env.REDIS_SENTINEL_HOSTS ||
      'redis-sentinel-1:26379,redis-sentinel-2:26379,redis-sentinel-3:26379';
    const sentinelMasterName =
      process.env.REDIS_SENTINEL_MASTER_NAME || 'mymaster';
    const redisConfig = createRedisConfig();

    this.logger.log(`Starting BullMQ Worker for queue: ${queueName}`);
    this.logger.debug(
      `REDIS_USE_SENTINEL=${process.env.REDIS_USE_SENTINEL}, useSentinel=true`,
    );
    this.logger.debug(`REDIS_SENTINEL_HOSTS=${sentinelHosts}`);
    this.logger.debug(`useSentinel && sentinelHosts = true`);
    this.logger.log(
      `Using Redis Sentinel with ${sentinelHosts.split(',').length} sentinel(s) for master: ${sentinelMasterName}`,
    );
    sentinelHosts.split(',').forEach((hostPort, index) => {
      this.logger.log(`  Sentinel ${index + 1}: ${hostPort.trim()}`);
    });

    try {
      this.worker = new Worker<Car>(
        queueName,
        async (job: Job<Car>) => {
          return this.processJob(job);
        },
        {
          connection: redisConfig,
          concurrency: 10, // Process up to 10 jobs concurrently
        },
      );

      // Event handlers
      this.worker.on('completed', (job) => {
        this.logger.log(`Job ${job.id} completed successfully`);
      });

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `Job ${job?.id} failed: ${err.message}`,
          err.stack,
          `Job data: ${JSON.stringify(job?.data)}`,
        );
      });

      this.worker.on('error', (err) => {
        // Log error but don't crash - ioredis will handle reconnection
        this.logger.warn(
          `Worker connection error: ${err.message}. Worker will attempt to reconnect automatically.`,
        );
        // Don't throw - let ioredis handle reconnection via Sentinel
      });

      this.worker.on('closing', () => {
        this.logger.warn('BullMQ Worker is closing connection...');
      });

      this.worker.on('closed', () => {
        this.logger.warn('BullMQ Worker connection closed');
        // Mark worker as null and attempt to reconnect if not shutting down
        const wasActive = this.worker !== null;
        this.worker = null;
        if (!this.isShuttingDown && wasActive) {
          this.scheduleReconnect();
        }
      });

      this.logger.log('BullMQ Worker started successfully');
      this.logger.log(
        `Redis connection: Sentinel (${sentinelHosts.split(',').length} sentinels) -> ${sentinelMasterName}`,
      );
      this.logger.log('BullMQ queue initialized: car-seeder-queue');
      this.isReconnecting = false; // Successfully started
    } catch (error) {
      this.isReconnecting = false;
      this.logger.error(
        `Error creating BullMQ Worker: ${error.message}`,
        error.stack,
      );
      throw error; // Re-throw to trigger retry logic
    }
  }

  private scheduleReconnect() {
    if (this.isShuttingDown) {
      return;
    }

    if (this.reconnectAttempts >= this.MAX_RECONNECT_ATTEMPTS) {
      this.logger.error(
        `Max reconnection attempts (${this.MAX_RECONNECT_ATTEMPTS}) reached. Worker will not retry automatically. Service continues running.`,
      );
      return;
    }

    this.reconnectAttempts++;
    const delay = this.RECONNECT_DELAY_MS * this.reconnectAttempts; // Exponential backoff

    this.logger.log(
      `Scheduling Worker reconnection attempt ${this.reconnectAttempts}/${this.MAX_RECONNECT_ATTEMPTS} in ${delay}ms`,
    );

    this.reconnectTimer = setTimeout(() => {
      if (!this.isShuttingDown) {
        this.logger.log('Attempting to reconnect BullMQ Worker...');
        this.startWorkerWithRetry();
      }
    }, delay);
  }

  private async processJob(job: Job<Car>): Promise<void> {
    this.logger.log(`Processing job ${job.id} with data: ${JSON.stringify(job.data)}`);

    try {
      // Validate the car data
      this.carValidationService.validate(job.data);
      this.logger.log(`Job ${job.id} validation passed`);

      // Save to database (Car interface matches CreateCarDto structure)
      await this.carService.create(job.data as CreateCarDto);
      this.logger.log(`Job ${job.id} saved to database successfully`);
    } catch (error) {
      if (error instanceof CarValidationError) {
        // Validation errors should not retry
        this.logger.error(
          `Job ${job.id} validation failed: ${error.message} (field: ${error.field})`,
        );
        throw error; // BullMQ will mark as failed without retry
      } else {
        // Database errors will be retried by BullMQ
        this.logger.error(
          `Job ${job.id} database error: ${error.message}`,
          error.stack,
        );
        throw error; // BullMQ will retry based on job configuration
      }
    }
  }

  private async stopWorker() {
    if (this.worker) {
      try {
        this.logger.log('Stopping BullMQ Worker...');
        await this.worker.close();
        this.worker = null;
        this.logger.log('BullMQ Worker stopped');
      } catch (error) {
        this.logger.error(
          `Error stopping BullMQ Worker: ${error.message}`,
          error.stack,
        );
        // Continue even if stop fails
        this.worker = null;
      }
    }
  }

  /**
   * Get the current status of the Worker
   */
  isWorkerActive(): boolean {
    return this.worker !== null && !this.worker.closing;
  }
}

