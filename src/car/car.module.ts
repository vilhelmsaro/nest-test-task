import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { CarController } from './car.controller';
import { CarService } from './car.service';
import { CarStatsService } from './car-stats.service';
import { CarStatsSchedulerService } from './car-stats-scheduler.service';
import { Car } from './entities/car.entity';
import { CacheModule } from '../cache/cache.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Car]),
    ScheduleModule.forRoot(),
    CacheModule,
  ],
  controllers: [CarController],
  providers: [CarService, CarStatsService, CarStatsSchedulerService],
  exports: [CarService],
})
export class CarModule {}

