import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { CarService } from './car.service';
import { CarStatsService } from './car-stats.service';
import { Car } from './entities/car.entity';
import { createMockRepository } from '../../test/utils/test-helpers';
import {
  createMockCar,
  createMockCarArray,
  createMockCreateCarDto,
  createMockUpdateCarDto,
  createMockAveragePriceStatArray,
  createMockPercentageStatArray,
  createMockModelPercentageStatArray,
} from '../../test/utils/mock-factories';

/**
 * CarService Unit Tests
 * 
 * These tests verify the business logic of car operations:
 * - CRUD operations (Create, Read, Update, Delete)
 * - Bulk operations
 * - Statistics delegation
 * 
 * We mock:
 * - CarRepository: To avoid real database calls
 * - CarStatsService: To test delegation without real stats logic
 * 
 * Note: Repository methods need type casting (as jest.Mock) because
 * TypeORM types don't include Jest mock methods.
 */
describe('CarService', () => {
  let service: CarService;
  let carRepository: Repository<Car>;
  let carStatsService: jest.Mocked<CarStatsService>;

  /**
   * Setup before each test:
   * - Creates real CarService (we're testing its logic)
   * - Mocks CarRepository (database) with jest.fn() methods
   * - Mocks CarStatsService for statistics operations
   * 
   * Why this works: We test service logic while controlling
   * database operations through mocks.
   */
  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarService, // Real service - testing its business logic
        {
          provide: getRepositoryToken(Car), // TypeORM repository token
          useValue: createMockRepository<Car>(), // Mock with all repository methods
        },
        {
          provide: CarStatsService, // Statistics service
          useValue: {
            getAveragePricePerModel: jest.fn(),
            getMakePercentage: jest.fn(),
            getModelPercentage: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CarService>(CarService);
    // Cast to jest.Mocked to access mock methods (find, save, etc.)
    carRepository = module.get<Repository<Car>>(getRepositoryToken(Car)) as jest.Mocked<Repository<Car>>;
    carStatsService = module.get<CarStatsService>(CarStatsService) as jest.Mocked<CarStatsService>;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  /**
   * Tests for create method
   * 
   * This method:
   * 1. Creates a Car entity from DTO using repository.create()
   * 2. Saves the entity to database using repository.save()
   * 3. Returns the saved car (with ID and timestamps)
   */
  describe('create', () => {
    /**
     * Test: Successful car creation
     * 
     * Why this test passes:
     * 1. repository.create() converts DTO to Car entity (no ID yet)
     * 2. repository.save() persists entity and returns it (with ID, timestamps)
     * 3. Service returns the saved car
     * 
     * What we verify:
     * - DTO is converted to entity correctly
     * - Entity is saved to database
     * - Saved entity (with generated fields) is returned
     */
    it('should create a car successfully', async () => {
      // Arrange: Set up DTO and expected result
      const createCarDto = createMockCreateCarDto(); // Data from controller
      const expectedCar = createMockCar(); // What will be returned (with ID, timestamps)

      // Mock: Repository creates entity from DTO
      (carRepository.create as jest.Mock).mockReturnValue(expectedCar as Car);
      // Mock: Repository saves entity and returns it with generated fields
      (carRepository.save as jest.Mock).mockResolvedValue(expectedCar);

      // Act: Service creates car
      const result = await service.create(createCarDto);

      // Assert: Verify creation process
      expect(result).toEqual(expectedCar); // Saved car returned
      expect(carRepository.create).toHaveBeenCalledWith(createCarDto); // DTO converted to entity
      expect(carRepository.save).toHaveBeenCalledWith(expectedCar); // Entity saved
    });

    it('should handle repository errors when creating car', async () => {
      // Arrange
      const createCarDto = createMockCreateCarDto();
      const error = new Error('Database error');

      (carRepository.create as jest.Mock).mockReturnValue({} as Car);
      (carRepository.save as jest.Mock).mockRejectedValue(error);

      // Act & Assert
      await expect(service.create(createCarDto)).rejects.toThrow('Database error');
    });
  });

  describe('findAll', () => {
    it('should return array of all cars', async () => {
      // Arrange
      const expectedCars = createMockCarArray(3);

      (carRepository.find as jest.Mock).mockResolvedValue(expectedCars);

      // Act
      const result = await service.findAll();

      // Assert
      expect(result).toEqual(expectedCars);
      expect(result).toHaveLength(3);
      expect(carRepository.find).toHaveBeenCalledTimes(1);
      expect(carRepository.find).toHaveBeenCalledWith();
    });

    it('should return empty array when no cars exist', async () => {
      // Arrange
      (carRepository.find as jest.Mock).mockResolvedValue([]);

      // Act
      const result = await service.findAll();

      // Assert
      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });
  });

  describe('findOne', () => {
    it('should return a car by id', async () => {
      // Arrange
      const carId = 1;
      const expectedCar = createMockCar({ id: carId });

      (carRepository.findOne as jest.Mock).mockResolvedValue(expectedCar);

      // Act
      const result = await service.findOne(carId);

      // Assert
      expect(result).toEqual(expectedCar);
      expect(carRepository.findOne).toHaveBeenCalledWith({ where: { id: carId } });
    });

    it('should throw NotFoundException when car is not found', async () => {
      // Arrange
      const carId = 999;

      (carRepository.findOne as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(service.findOne(carId)).rejects.toThrow(NotFoundException);
      await expect(service.findOne(carId)).rejects.toThrow(`Car with id ${carId} not found`);
      expect(carRepository.findOne).toHaveBeenCalledWith({ where: { id: carId } });
    });
  });

  /**
   * Tests for update method
   * 
   * This method:
   * 1. Checks if car exists (findOne)
   * 2. Updates car in database (update)
   * 3. Fetches updated car (findOne again)
   * 4. Returns updated car
   */
  describe('update', () => {
    /**
     * Test: Successful car update
     * 
     * Why this test passes:
     * 1. First findOne() checks car exists (returns existing car)
     * 2. update() modifies car in database
     * 3. Second findOne() fetches updated car (returns updated car)
     * 4. Service returns the updated car
     * 
     * What we verify:
     * - Car existence is checked before update
     * - Update is performed with correct data
     * - Updated car is fetched and returned
     * 
     * Note: findOne is called twice - once to check existence,
     * once after update to get the fresh data from database.
     */
    it('should update a car successfully', async () => {
      // Arrange: Set up existing car and update data
      const carId = 1;
      const updateCarDto = createMockUpdateCarDto(); // Partial update data
      const existingCar = createMockCar({ id: carId }); // Car before update
      const updatedCar = createMockCar({ id: carId, ...updateCarDto }); // Car after update

      // Mock: First call checks existence, second call gets updated car
      (carRepository.findOne as jest.Mock)
        .mockResolvedValueOnce(existingCar) // First call: car exists
        .mockResolvedValueOnce(updatedCar); // Second call: get updated car
      // Mock: Update operation succeeds
      (carRepository.update as jest.Mock).mockResolvedValue({ affected: 1 } as any);

      // Act: Service updates car
      const result = await service.update(carId, updateCarDto);

      // Assert: Verify update process
      expect(result).toEqual(updatedCar); // Updated car returned
      expect(carRepository.findOne).toHaveBeenCalledWith({ where: { id: carId } });
      expect(carRepository.update).toHaveBeenCalledWith(carId, updateCarDto); // Update executed
    });

    it('should throw NotFoundException when updating non-existent car', async () => {
      // Arrange
      const carId = 999;
      const updateCarDto = createMockUpdateCarDto();

      (carRepository.findOne as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(service.update(carId, updateCarDto)).rejects.toThrow(NotFoundException);
      await expect(service.update(carId, updateCarDto)).rejects.toThrow(
        `Car with id ${carId} not found`,
      );
      expect(carRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should delete a car successfully', async () => {
      // Arrange
      const carId = 1;
      const existingCar = createMockCar({ id: carId });

      (carRepository.findOne as jest.Mock).mockResolvedValue(existingCar);
      (carRepository.delete as jest.Mock).mockResolvedValue({ affected: 1 } as any);

      // Act
      const result = await service.remove(carId);

      // Assert
      expect(result).toEqual({
        success: true,
        message: 'Car deleted successfully',
      });
      expect(carRepository.findOne).toHaveBeenCalledWith({ where: { id: carId } });
      expect(carRepository.delete).toHaveBeenCalledWith(carId);
    });

    it('should throw NotFoundException when deleting non-existent car', async () => {
      // Arrange
      const carId = 999;

      (carRepository.findOne as jest.Mock).mockResolvedValue(null);

      // Act & Assert
      await expect(service.remove(carId)).rejects.toThrow(NotFoundException);
      await expect(service.remove(carId)).rejects.toThrow(`Car with id ${carId} not found`);
      expect(carRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('createMany', () => {
    it('should create multiple cars successfully', async () => {
      // Arrange
      const createCarDtos = [
        createMockCreateCarDto({ normalizedMake: 'toyota', normalizedModel: 'corolla' }),
        createMockCreateCarDto({ normalizedMake: 'honda', normalizedModel: 'civic' }),
      ];
      const expectedCars = createMockCarArray(2);

      (carRepository.create as jest.Mock).mockReturnValue(expectedCars as any);
      (carRepository.save as jest.Mock).mockResolvedValue(expectedCars);

      // Act
      const result = await service.createMany(createCarDtos);

      // Assert
      expect(result).toEqual(expectedCars);
      expect(result).toHaveLength(2);
      expect(carRepository.create).toHaveBeenCalledWith(createCarDtos);
      expect(carRepository.save).toHaveBeenCalledWith(expectedCars);
    });

    it('should handle empty array', async () => {
      // Arrange
      (carRepository.create as jest.Mock).mockReturnValue([] as any);
      (carRepository.save as jest.Mock).mockResolvedValue([]);

      // Act
      const result = await service.createMany([]);

      // Assert
      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });
  });

  /**
   * Tests for statistics methods
   * 
   * These methods delegate to CarStatsService. We verify:
   * - Service correctly delegates to CarStatsService
   * - Results are passed through without modification
   * 
   * Why delegation: CarService acts as a facade, keeping controller
   * simple while CarStatsService handles complex statistics logic.
   */
  describe('getAveragePricePerModel', () => {
    /**
     * Test: Service delegates to CarStatsService
     * 
     * Why this test passes:
     * - CarService.getAveragePricePerModel() calls CarStatsService
     * - CarStatsService returns statistics
     * - CarService returns them unchanged
     * 
     * What we verify:
     * - Delegation happens correctly
     * - No data transformation occurs
     * - Service is called exactly once
     */
    it('should delegate to CarStatsService', async () => {
      // Arrange: Set up statistics data
      const expectedStats = createMockAveragePriceStatArray(3);

      // Mock: CarStatsService returns statistics
      carStatsService.getAveragePricePerModel.mockResolvedValue(expectedStats);

      // Act: Service delegates to stats service
      const result = await service.getAveragePricePerModel();

      // Assert: Verify delegation
      expect(result).toEqual(expectedStats); // Data passed through unchanged
      expect(carStatsService.getAveragePricePerModel).toHaveBeenCalledTimes(1); // Delegated once
    });
  });

  describe('getMakePercentage', () => {
    it('should delegate to CarStatsService', async () => {
      // Arrange
      const expectedStats = createMockPercentageStatArray(3);

      carStatsService.getMakePercentage.mockResolvedValue(expectedStats);

      // Act
      const result = await service.getMakePercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(carStatsService.getMakePercentage).toHaveBeenCalledTimes(1);
    });
  });

  describe('getModelPercentage', () => {
    it('should delegate to CarStatsService', async () => {
      // Arrange
      const expectedStats = createMockModelPercentageStatArray(3);

      carStatsService.getModelPercentage.mockResolvedValue(expectedStats);

      // Act
      const result = await service.getModelPercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(carStatsService.getModelPercentage).toHaveBeenCalledTimes(1);
    });
  });
});
