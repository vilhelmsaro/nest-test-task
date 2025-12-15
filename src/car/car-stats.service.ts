import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';

export interface AveragePriceStat {
  make: string;
  model: string;
  averagePrice: number;
}

export interface PercentageStat {
  make?: string;
  model?: string;
  percentage: number;
}

@Injectable()
export class CarStatsService implements OnModuleInit {
  private readonly logger = new Logger(CarStatsService.name);
  private readonly CACHE_KEYS = {
    AVERAGE_PRICE: 'stats:average-price-per-model',
    MAKE_PERCENTAGE: 'stats:make-percentage',
    MODEL_PERCENTAGE: 'stats:model-percentage',
  };

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cacheService: CacheService,
  ) {}

  async onModuleInit() {
    await this.initializeMaterializedViews();
  }

  /**
   * Initialize materialized views on application startup
   */
  private async initializeMaterializedViews(): Promise<void> {
    try {
      this.logger.log('Initializing materialized views...');

      // Check if views exist, create if they don't
      const viewsExist = await this.checkMaterializedViewsExist();

      if (!viewsExist.averagePrice) {
        // Create average price stats view
        await this.dataSource.query(`
          CREATE MATERIALIZED VIEW car_average_price_stats AS
          SELECT 
            "normalizedMake" as make,
            "normalizedModel" as model,
            ROUND(AVG(price), 2) as averagePrice,
            COUNT(*) as carCount
          FROM cars
          GROUP BY "normalizedMake", "normalizedModel";
        `);

        // Create index for average price stats
        await this.dataSource.query(`
          CREATE UNIQUE INDEX idx_car_stats_make_model 
          ON car_average_price_stats(make, model);
        `);
        this.logger.log('Created car_average_price_stats materialized view');
      }

      if (!viewsExist.makePercentage) {
        // Create make percentage stats view
        await this.dataSource.query(`
          CREATE MATERIALIZED VIEW car_make_percentage_stats AS
          SELECT 
            "normalizedMake" as make,
            COUNT(*) as count,
            ROUND((COUNT(*) * 100.0 / NULLIF((SELECT COUNT(*) FROM cars), 0)), 2) as percentage
          FROM cars
          GROUP BY "normalizedMake";
        `);

        // Create index for make percentage stats
        await this.dataSource.query(`
          CREATE UNIQUE INDEX idx_car_make_stats 
          ON car_make_percentage_stats(make);
        `);
        this.logger.log('Created car_make_percentage_stats materialized view');
      }

      if (!viewsExist.modelPercentage) {
        // Create model percentage stats view
        await this.dataSource.query(`
          CREATE MATERIALIZED VIEW car_model_percentage_stats AS
          SELECT 
            "normalizedModel" as model,
            COUNT(*) as count,
            ROUND((COUNT(*) * 100.0 / NULLIF((SELECT COUNT(*) FROM cars), 0)), 2) as percentage
          FROM cars
          GROUP BY "normalizedModel";
        `);

        // Create index for model percentage stats
        await this.dataSource.query(`
          CREATE UNIQUE INDEX idx_car_model_stats 
          ON car_model_percentage_stats(model);
        `);
        this.logger.log('Created car_model_percentage_stats materialized view');
      }

      // Initial refresh
      await this.refreshMaterializedViews();

      this.logger.log('Materialized views initialized successfully');
    } catch (error) {
      this.logger.error(
        `Failed to initialize materialized views: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Check if materialized views exist
   */
  private async checkMaterializedViewsExist(): Promise<{
    averagePrice: boolean;
    makePercentage: boolean;
    modelPercentage: boolean;
  }> {
    try {
      const result = await this.dataSource.query(`
        SELECT matviewname 
        FROM pg_matviews 
        WHERE schemaname = 'public' 
        AND matviewname IN (
          'car_average_price_stats',
          'car_make_percentage_stats',
          'car_model_percentage_stats'
        );
      `);

      const existingViews = result.map((row: any) => row.matviewname);

      return {
        averagePrice: existingViews.includes('car_average_price_stats'),
        makePercentage: existingViews.includes('car_make_percentage_stats'),
        modelPercentage: existingViews.includes('car_model_percentage_stats'),
      };
    } catch (error) {
      this.logger.warn(
        `Error checking materialized views existence: ${error.message}`,
      );
      // If we can't check, assume they don't exist and try to create
      return {
        averagePrice: false,
        makePercentage: false,
        modelPercentage: false,
      };
    }
  }

  /**
   * Refresh all materialized views
   */
  async refreshMaterializedViews(): Promise<{
    duration: number;
    rowCounts: {
      averagePrice: number;
      makePercentage: number;
      modelPercentage: number;
    };
  }> {
    const startTime = Date.now();

    try {
      this.logger.log('Refreshing materialized views...');

      // Refresh all views in a transaction
      await this.dataSource.transaction(async (manager) => {
        // Refresh average price stats
        await manager.query(
          'REFRESH MATERIALIZED VIEW CONCURRENTLY car_average_price_stats;',
        );

        // Refresh make percentage stats
        await manager.query(
          'REFRESH MATERIALIZED VIEW CONCURRENTLY car_make_percentage_stats;',
        );

        // Refresh model percentage stats
        await manager.query(
          'REFRESH MATERIALIZED VIEW CONCURRENTLY car_model_percentage_stats;',
        );
      });

      // Get row counts
      const [averagePriceResult] = await this.dataSource.query(
        'SELECT COUNT(*) as count FROM car_average_price_stats;',
      );
      const [makePercentageResult] = await this.dataSource.query(
        'SELECT COUNT(*) as count FROM car_make_percentage_stats;',
      );
      const [modelPercentageResult] = await this.dataSource.query(
        'SELECT COUNT(*) as count FROM car_model_percentage_stats;',
      );

      const duration = Date.now() - startTime;
      const rowCounts = {
        averagePrice: parseInt(averagePriceResult.count, 10),
        makePercentage: parseInt(makePercentageResult.count, 10),
        modelPercentage: parseInt(modelPercentageResult.count, 10),
      };

      // Invalidate cache after refresh
      await this.cacheService.delete(this.CACHE_KEYS.AVERAGE_PRICE);
      await this.cacheService.delete(this.CACHE_KEYS.MAKE_PERCENTAGE);
      await this.cacheService.delete(this.CACHE_KEYS.MODEL_PERCENTAGE);

      this.logger.log(
        `Materialized views refreshed in ${duration}ms. Row counts: ${JSON.stringify(rowCounts)}`,
      );

      return { duration, rowCounts };
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error(
        `Failed to refresh materialized views after ${duration}ms: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get average price per model with caching
   */
  async getAveragePricePerModel(): Promise<AveragePriceStat[]> {
    // Try cache first
    const cached = await this.cacheService.get<AveragePriceStat[]>(
      this.CACHE_KEYS.AVERAGE_PRICE,
    );
    if (cached) {
      return cached;
    }

    // Cache miss - query materialized view
    try {
      const results = await this.dataSource.query(`
        SELECT make, model, ROUND(averagePrice, 2) as averagePrice
        FROM car_average_price_stats
        ORDER BY make, model;
      `);

      const stats: AveragePriceStat[] = results.map((row: any) => ({
        make: row.make,
        model: row.model,
        averagePrice: parseFloat(row.averageprice),
      }));

      // Cache the result
      await this.cacheService.set(this.CACHE_KEYS.AVERAGE_PRICE, stats);

      return stats;
    } catch (error) {
      this.logger.error(
        `Error getting average price per model: ${error.message}`,
        error.stack,
      );
      // Fallback to base table query
      return this.getAveragePricePerModelFromBaseTable();
    }
  }

  /**
   * Fallback: Get average price from base table
   */
  private async getAveragePricePerModelFromBaseTable(): Promise<
    AveragePriceStat[]
  > {
    try {
      const results = await this.dataSource.query(`
        SELECT 
          "normalizedMake" as make,
          "normalizedModel" as model,
          ROUND(AVG(price), 2) as averagePrice
        FROM cars
        GROUP BY "normalizedMake", "normalizedModel"
        ORDER BY "normalizedMake", "normalizedModel";
      `);

      return results.map((row: any) => ({
        make: row.make,
        model: row.model,
        averagePrice: parseFloat(row.averageprice),
      }));
    } catch (error) {
      this.logger.error(
        `Error getting average price from base table: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Get make percentage distribution with caching
   */
  async getMakePercentage(): Promise<PercentageStat[]> {
    // Try cache first
    const cached = await this.cacheService.get<PercentageStat[]>(
      this.CACHE_KEYS.MAKE_PERCENTAGE,
    );
    if (cached) {
      return cached;
    }

    // Cache miss - query materialized view
    try {
      const results = await this.dataSource.query(`
        SELECT make, ROUND(percentage, 2) as percentage
        FROM car_make_percentage_stats
        ORDER BY make;
      `);

      const stats: PercentageStat[] = results.map((row: any) => ({
        make: row.make,
        percentage: parseFloat(row.percentage) || 0,
      }));

      // Cache the result
      await this.cacheService.set(this.CACHE_KEYS.MAKE_PERCENTAGE, stats);

      return stats;
    } catch (error) {
      this.logger.error(
        `Error getting make percentage: ${error.message}`,
        error.stack,
      );
      // Fallback to base table query
      return this.getMakePercentageFromBaseTable();
    }
  }

  /**
   * Fallback: Get make percentage from base table
   */
  private async getMakePercentageFromBaseTable(): Promise<PercentageStat[]> {
    try {
      const results = await this.dataSource.query(`
        SELECT 
          "normalizedMake" as make,
          ROUND((COUNT(*) * 100.0 / NULLIF((SELECT COUNT(*) FROM cars), 0)), 2) as percentage
        FROM cars
        GROUP BY "normalizedMake"
        ORDER BY "normalizedMake";
      `);

      return results.map((row: any) => ({
        make: row.make,
        percentage: parseFloat(row.percentage) || 0,
      }));
    } catch (error) {
      this.logger.error(
        `Error getting make percentage from base table: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Get model percentage distribution with caching
   */
  async getModelPercentage(): Promise<PercentageStat[]> {
    // Try cache first
    const cached = await this.cacheService.get<PercentageStat[]>(
      this.CACHE_KEYS.MODEL_PERCENTAGE,
    );
    if (cached) {
      return cached;
    }

    // Cache miss - query materialized view
    try {
      const results = await this.dataSource.query(`
        SELECT model, ROUND(percentage, 2) as percentage
        FROM car_model_percentage_stats
        ORDER BY model;
      `);

      const stats: PercentageStat[] = results.map((row: any) => ({
        model: row.model,
        percentage: parseFloat(row.percentage) || 0,
      }));

      // Cache the result
      await this.cacheService.set(this.CACHE_KEYS.MODEL_PERCENTAGE, stats);

      return stats;
    } catch (error) {
      this.logger.error(
        `Error getting model percentage: ${error.message}`,
        error.stack,
      );
      // Fallback to base table query
      return this.getModelPercentageFromBaseTable();
    }
  }

  /**
   * Fallback: Get model percentage from base table
   */
  private async getModelPercentageFromBaseTable(): Promise<PercentageStat[]> {
    try {
      const results = await this.dataSource.query(`
        SELECT 
          "normalizedModel" as model,
          ROUND((COUNT(*) * 100.0 / NULLIF((SELECT COUNT(*) FROM cars), 0)), 2) as percentage
        FROM cars
        GROUP BY "normalizedModel"
        ORDER BY "normalizedModel";
      `);

      return results.map((row: any) => ({
        model: row.model,
        percentage: parseFloat(row.percentage) || 0,
      }));
    } catch (error) {
      this.logger.error(
        `Error getting model percentage from base table: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }
}
