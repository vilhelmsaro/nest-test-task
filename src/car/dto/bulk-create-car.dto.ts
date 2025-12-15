import { ApiProperty } from '@nestjs/swagger';
import { IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateCarDto } from './create-car.dto';

export class BulkCreateCarDto {
  @ApiProperty({
    type: [CreateCarDto],
    description: 'Array of car objects to create',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCarDto)
  cars: CreateCarDto[];
}

