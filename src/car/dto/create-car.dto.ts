import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsNotEmpty,
  Min,
  Max,
  IsInt,
} from 'class-validator';

export class CreateCarDto {
  @ApiProperty({ example: 'toyota', description: 'Normalized make of the car' })
  @IsString()
  @IsNotEmpty()
  normalizedMake: string;

  @ApiProperty({
    example: 'corolla',
    description: 'Normalized model of the car',
  })
  @IsString()
  @IsNotEmpty()
  normalizedModel: string;

  @ApiProperty({ example: 2020, description: 'Year of the car' })
  @IsNumber()
  @IsInt()
  @Min(1900)
  @Max(new Date().getFullYear() + 1)
  year: number;

  @ApiProperty({ example: 25000.5, description: 'Price of the car' })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiProperty({ example: 'New York', description: 'Location of the car' })
  @IsString()
  @IsNotEmpty()
  location: string;
}

