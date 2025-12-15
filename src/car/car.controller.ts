import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { CarService } from './car.service';
import { CarStatsService } from './car-stats.service';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { BulkCreateCarDto } from './dto/bulk-create-car.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('Cars')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('cars')
export class CarController {
  constructor(
    private readonly carService: CarService,
    private readonly carStatsService: CarStatsService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a new car' })
  @ApiResponse({ status: 201, description: 'Car created successfully' })
  create(@Body() createCarDto: CreateCarDto) {
    return this.carService.create(createCarDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all cars' })
  @ApiResponse({ status: 200, description: 'List of all cars' })
  findAll() {
    return this.carService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a car by ID' })
  @ApiResponse({ status: 200, description: 'Car found' })
  @ApiResponse({ status: 404, description: 'Car not found' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.carService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a car' })
  @ApiResponse({ status: 200, description: 'Car updated successfully' })
  @ApiResponse({ status: 404, description: 'Car not found' })
  update(@Param('id', ParseIntPipe) id: number, @Body() updateCarDto: UpdateCarDto) {
    return this.carService.update(id, updateCarDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a car' })
  @ApiResponse({ status: 200, description: 'Car deleted successfully' })
  @ApiResponse({ status: 404, description: 'Car not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID format' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    const result = await this.carService.remove(id);
    return {
      ok: true,
      ...result,
    };
  }

  @Get('stats/average-price-per-model')
  @ApiOperation({
    summary: 'Get average price per model grouped by make and model',
  })
  @ApiResponse({
    status: 200,
    description: 'Average price per model statistics',
  })
  getAveragePricePerModel() {
    return this.carService.getAveragePricePerModel();
  }

  @Get('stats/make-percentage')
  @ApiOperation({ summary: 'Get percentage distribution per make' })
  @ApiResponse({ status: 200, description: 'Make percentage statistics' })
  getMakePercentage() {
    return this.carService.getMakePercentage();
  }

  @Get('stats/model-percentage')
  @ApiOperation({ summary: 'Get percentage distribution per model' })
  @ApiResponse({ status: 200, description: 'Model percentage statistics' })
  getModelPercentage() {
    return this.carService.getModelPercentage();
  }

  @Post('ingest')
  @ApiOperation({
    summary: 'Bulk ingest car data (for data seeder integration)',
  })
  @ApiResponse({
    status: 201,
    description: 'Cars ingested successfully',
  })
  async bulkIngest(@Body() bulkCreateCarDto: BulkCreateCarDto) {
    return this.carService.createMany(bulkCreateCarDto.cars);
  }

  @Post('stats/refresh')
  @ApiOperation({
    summary: 'Manually refresh materialized views for statistics',
  })
  @ApiResponse({
    status: 200,
    description: 'Materialized views refreshed successfully',
  })
  @ApiResponse({
    status: 500,
    description: 'Failed to refresh materialized views',
  })
  async refreshStats() {
    const result = await this.carStatsService.refreshMaterializedViews();
    return {
      success: true,
      message: 'Materialized views refreshed successfully',
      duration: result.duration,
      rowCounts: result.rowCounts,
    };
  }
}

