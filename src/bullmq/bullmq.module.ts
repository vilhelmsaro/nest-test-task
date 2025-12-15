import { Module } from '@nestjs/common';
import { BullMQService } from './bullmq.service';
import { CarModule } from '../car/car.module';
import { CarValidationService } from '../car/car-validation.service';

@Module({
  imports: [CarModule],
  providers: [BullMQService, CarValidationService],
})
export class BullMQModule {}



