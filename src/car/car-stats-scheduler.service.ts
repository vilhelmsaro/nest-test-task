import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { CarStatsService } from './car-stats.service';

@Injectable()
export class CarStatsSchedulerService {
  private readonly logger = new Logger(CarStatsSchedulerService.name);
  private readonly refreshIntervalMinutes: number;

  constructor(
    private readonly carStatsService: CarStatsService,
    private readonly configService: ConfigService,
  ) {
    this.refreshIntervalMinutes = parseInt(
      this.configService.get<string>('STATS_REFRESH_INTERVAL_MINUTES', '1'),
      10,
    );
  }

  /**
   * Refresh materialized views periodically
   * Default: Every 1 minute (configurable via STATS_REFRESH_INTERVAL_MINUTES)
   */
  @Cron('0 * * * * *') // Every minute at :00 seconds
  async handleMaterializedViewRefresh() {
    // Override cron expression if custom interval is set
    // For now, using default 1 minute. To customize, use dynamic cron or multiple methods
    try {
      this.logger.log(
        `Starting scheduled materialized view refresh (interval: ${this.refreshIntervalMinutes} minute(s))`,
      );

      const result = await this.carStatsService.refreshMaterializedViews();

      this.logger.log(
        `Scheduled refresh completed in ${result.duration}ms. ` +
          `Row counts - Average Price: ${result.rowCounts.averagePrice}, ` +
          `Make Percentage: ${result.rowCounts.makePercentage}, ` +
          `Model Percentage: ${result.rowCounts.modelPercentage}`,
      );
    } catch (error) {
      this.logger.error(
        `Scheduled materialized view refresh failed: ${error.message}`,
        error.stack,
      );
    }
  }
}
