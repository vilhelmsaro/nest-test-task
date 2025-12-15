import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Car } from './entities/car.entity';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { CarStatsService } from './car-stats.service';

@Injectable()
export class CarService {
  constructor(
    @InjectRepository(Car)
    private carRepository: Repository<Car>,
    private readonly carStatsService: CarStatsService,
  ) {}

  async create(createCarDto: CreateCarDto): Promise<Car> {
    const car = this.carRepository.create(createCarDto);
    return this.carRepository.save(car);
  }

  async findAll(): Promise<Car[]> {
    return this.carRepository.find();
  }

  async findOne(id: number): Promise<Car> {
    const car = await this.carRepository.findOne({ where: { id } });
    if (!car) {
      throw new NotFoundException(`Car with id ${id} not found`);
    }
    return car;
  }

  async update(id: number, updateCarDto: UpdateCarDto): Promise<Car> {
    const car = await this.carRepository.findOne({ where: { id } });
    if (!car) {
      throw new NotFoundException(`Car with id ${id} not found`);
    }
    await this.carRepository.update(id, updateCarDto);
    return this.findOne(id);
  }

  async remove(id: number): Promise<{ success: boolean; message: string }> {
    const car = await this.carRepository.findOne({ where: { id } });
    if (!car) {
      throw new NotFoundException(`Car with id ${id} not found`);
    }
    
    await this.carRepository.delete(id);
    return {
      success: true,
      message: 'Car deleted successfully',
    };
  }

  async createMany(cars: CreateCarDto[]): Promise<Car[]> {
    const carEntities = this.carRepository.create(cars);
    return this.carRepository.save(carEntities);
  }

  async getAveragePricePerModel(): Promise<any[]> {
    return this.carStatsService.getAveragePricePerModel();
  }

  async getMakePercentage(): Promise<any[]> {
    return this.carStatsService.getMakePercentage();
  }

  async getModelPercentage(): Promise<any[]> {
    return this.carStatsService.getModelPercentage();
  }
}

