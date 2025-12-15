import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CarController } from './car.controller';
import { CarService } from './car.service';
import { CarStatsService } from './car-stats.service';
import { createMockService } from '../../test/utils/test-helpers';
import {
  createMockCar,
  createMockCarArray,
  createMockCreateCarDto,
  createMockUpdateCarDto,
  createMockBulkCreateCarDto,
  createMockAveragePriceStatArray,
  createMockPercentageStatArray,
  createMockModelPercentageStatArray,
} from '../../test/utils/mock-factories';

/**
 * CarController Unit Tests
 * 
 * These tests verify that the CarController correctly:
 * - Handles HTTP requests (GET, POST, PATCH, DELETE)
 * - Validates route parameters (like :id)
 * - Delegates business logic to services
 * - Returns proper HTTP responses
 * 
 * All endpoints are protected by JwtAuthGuard (tested separately in e2e tests).
 * We mock both CarService and CarStatsService to test controller in isolation.
 */
describe('CarController', () => {
  let controller: CarController;
  let carService: jest.Mocked<CarService>;
  let carStatsService: jest.Mocked<CarStatsService>;

  /**
   * Setup before each test:
   * - Creates mocks for CarService and CarStatsService
   * - Uses plain objects (not Proxy) to avoid NestJS DI issues
   * - Provides mocks to test module
   * 
   * Why plain objects: Proxy-based mocks cause NestJS module compilation to hang.
   * Plain objects with jest.fn() work reliably.
   */
  beforeEach(async () => {
    // Mock CarStatsService - handles statistics operations
    const mockCarStatsService = {
      getAveragePricePerModel: jest.fn(),
      getMakePercentage: jest.fn(),
      getModelPercentage: jest.fn(),
      refreshMaterializedViews: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarController], // Controller we're testing
      providers: [
        {
          provide: CarService, // Main service for CRUD operations
          useValue: {
            create: jest.fn(), // Create single car
            findAll: jest.fn(), // Get all cars
            findOne: jest.fn(), // Get car by ID
            update: jest.fn(), // Update car
            remove: jest.fn(), // Delete car
            createMany: jest.fn(), // Bulk create
            getAveragePricePerModel: jest.fn(), // Delegates to CarStatsService
            getMakePercentage: jest.fn(), // Delegates to CarStatsService
            getModelPercentage: jest.fn(), // Delegates to CarStatsService
          },
        },
        {
          provide: CarStatsService, // Statistics service
          useValue: mockCarStatsService,
        },
      ],
    }).compile();

    controller = module.get<CarController>(CarController);
    carService = module.get<CarService>(CarService) as jest.Mocked<CarService>;
    carStatsService = module.get<CarStatsService>(
      CarStatsService,
    ) as jest.Mocked<CarStatsService>;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  /**
   * POST /cars - Create a new car
   * 
   * Endpoint receives CreateCarDto in request body, validates it,
   * and calls CarService.create() to persist the car.
   */
  describe('POST /cars', () => {
    /**
     * Test: Successful car creation
     * 
     * Why this test passes:
     * 1. Controller receives CreateCarDto from request body
     * 2. Controller calls carService.create() with the DTO
     * 3. Service returns created car entity
     * 4. Controller returns the car (NestJS serializes to JSON)
     * 
     * What we verify:
     * - Controller passes DTO to service correctly
     * - Controller returns service response
     * - Service is called exactly once
     */
    it('should create a car successfully', async () => {
      // Arrange: Set up request data and expected response
      const createCarDto = createMockCreateCarDto(); // Data from HTTP request body
      const expectedCar = createMockCar(); // What service will return (with ID, timestamps)

      // Mock: Service successfully creates car
      carService.create.mockResolvedValue(expectedCar);

      // Act: Controller handles POST request
      const result = await controller.create(createCarDto);

      // Assert: Verify controller behavior
      expect(result).toEqual(expectedCar); // Controller returns service response
      expect(carService.create).toHaveBeenCalledWith(createCarDto); // DTO passed correctly
      expect(carService.create).toHaveBeenCalledTimes(1); // No duplicate calls
    });

    it('should handle service errors when creating car', async () => {
      // Arrange
      const createCarDto = createMockCreateCarDto();
      const error = new Error('Database error');

      carService.create.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.create(createCarDto)).rejects.toThrow('Database error');
      expect(carService.create).toHaveBeenCalledWith(createCarDto);
    });
  });

  describe('GET /cars', () => {
    it('should return array of all cars', async () => {
      // Arrange
      const expectedCars = createMockCarArray(3);

      carService.findAll.mockResolvedValue(expectedCars);

      // Act
      const result = await controller.findAll();

      // Assert
      expect(result).toEqual(expectedCars);
      expect(result).toHaveLength(3);
      expect(carService.findAll).toHaveBeenCalledTimes(1);
    });

    it('should return empty array when no cars exist', async () => {
      // Arrange
      carService.findAll.mockResolvedValue([]);

      // Act
      const result = await controller.findAll();

      // Assert
      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
      expect(carService.findAll).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * GET /cars/:id - Get a car by ID
   * 
   * Endpoint extracts :id from URL (converted to number by ParseIntPipe),
   * calls CarService.findOne(), and returns the car or 404.
   */
  describe('GET /cars/:id', () => {
    /**
     * Test: Car found and returned
     * 
     * Why this test passes:
     * - ParseIntPipe converts string ":id" to number
     * - Controller calls service with numeric ID
     * - Service returns car entity
     * - Controller returns car (becomes 200 OK with JSON body)
     * 
     * What we verify:
     * - ID parameter is passed correctly
     * - Service is called with correct ID
     * - Response contains the car data
     */
    it('should return a car by id', async () => {
      // Arrange: Set up route parameter and expected response
      const carId = 1; // Extracted from URL :id by ParseIntPipe
      const expectedCar = createMockCar({ id: carId });

      // Mock: Service finds the car
      carService.findOne.mockResolvedValue(expectedCar);

      // Act: Controller handles GET request with ID parameter
      const result = await controller.findOne(carId);

      // Assert: Verify correct car is returned
      expect(result).toEqual(expectedCar); // Car data in response
      expect(carService.findOne).toHaveBeenCalledWith(carId); // ID passed correctly
      expect(carService.findOne).toHaveBeenCalledTimes(1);
    });

    /**
     * Test: Car not found returns 404
     * 
     * Why this test passes:
     * - Service throws NotFoundException when car doesn't exist
     * - Controller doesn't catch it (NestJS exception filter handles it)
     * - Exception becomes 404 Not Found HTTP response
     * 
     * What we verify:
     * - NotFoundException is thrown for missing cars
     * - Service was called (error happened after lookup)
     */
    it('should throw NotFoundException when car is not found', async () => {
      // Arrange: Car doesn't exist
      const carId = 999; // Non-existent ID
      const error = new NotFoundException(`Car with id ${carId} not found`);

      // Mock: Service throws NotFoundException
      carService.findOne.mockRejectedValue(error);

      // Act & Assert: Verify 404 error
      await expect(controller.findOne(carId)).rejects.toThrow(NotFoundException);
      expect(carService.findOne).toHaveBeenCalledWith(carId); // Service was called
    });
  });

  describe('PATCH /cars/:id', () => {
    it('should update a car successfully', async () => {
      // Arrange
      const carId = 1;
      const updateCarDto = createMockUpdateCarDto();
      const expectedCar = createMockCar({ id: carId, ...updateCarDto });

      carService.update.mockResolvedValue(expectedCar);

      // Act
      const result = await controller.update(carId, updateCarDto);

      // Assert
      expect(result).toEqual(expectedCar);
      expect(carService.update).toHaveBeenCalledWith(carId, updateCarDto);
      expect(carService.update).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException when updating non-existent car', async () => {
      // Arrange
      const carId = 999;
      const updateCarDto = createMockUpdateCarDto();
      const error = new NotFoundException(`Car with id ${carId} not found`);

      carService.update.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.update(carId, updateCarDto)).rejects.toThrow(NotFoundException);
      expect(carService.update).toHaveBeenCalledWith(carId, updateCarDto);
    });
  });

  describe('DELETE /cars/:id', () => {
    it('should delete a car successfully', async () => {
      // Arrange
      const carId = 1;
      const expectedResult = {
        ok: true,
        success: true,
        message: 'Car deleted successfully',
      };

      carService.remove.mockResolvedValue({
        success: true,
        message: 'Car deleted successfully',
      });

      // Act
      const result = await controller.remove(carId);

      // Assert
      expect(result).toEqual(expectedResult);
      expect(carService.remove).toHaveBeenCalledWith(carId);
      expect(carService.remove).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException when deleting non-existent car', async () => {
      // Arrange
      const carId = 999;
      const error = new NotFoundException(`Car with id ${carId} not found`);

      carService.remove.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.remove(carId)).rejects.toThrow(NotFoundException);
      expect(carService.remove).toHaveBeenCalledWith(carId);
    });
  });

  describe('POST /cars/ingest', () => {
    it('should bulk ingest cars successfully', async () => {
      // Arrange
      const bulkCreateCarDto = createMockBulkCreateCarDto(2);
      const expectedCars = createMockCarArray(2);

      carService.createMany.mockResolvedValue(expectedCars);

      // Act
      const result = await controller.bulkIngest(bulkCreateCarDto);

      // Assert
      expect(result).toEqual(expectedCars);
      expect(result).toHaveLength(2);
      expect(carService.createMany).toHaveBeenCalledWith(bulkCreateCarDto.cars);
      expect(carService.createMany).toHaveBeenCalledTimes(1);
    });

    it('should handle empty array in bulk ingest', async () => {
      // Arrange
      const bulkCreateCarDto = createMockBulkCreateCarDto(0);
      carService.createMany.mockResolvedValue([]);

      // Act
      const result = await controller.bulkIngest(bulkCreateCarDto);

      // Assert
      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
      expect(carService.createMany).toHaveBeenCalledWith([]);
    });
  });

  describe('GET /cars/stats/average-price-per-model', () => {
    it('should return average price per model statistics', async () => {
      // Arrange
      const expectedStats = createMockAveragePriceStatArray(3);

      carService.getAveragePricePerModel.mockResolvedValue(expectedStats);

      // Act
      const result = await controller.getAveragePricePerModel();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(result).toHaveLength(3);
      expect(carService.getAveragePricePerModel).toHaveBeenCalledTimes(1);
    });

    it('should return empty array when no stats available', async () => {
      // Arrange
      carService.getAveragePricePerModel.mockResolvedValue([]);

      // Act
      const result = await controller.getAveragePricePerModel();

      // Assert
      expect(result).toEqual([]);
      expect(carService.getAveragePricePerModel).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /cars/stats/make-percentage', () => {
    it('should return make percentage statistics', async () => {
      // Arrange
      const expectedStats = createMockPercentageStatArray(3);

      carService.getMakePercentage.mockResolvedValue(expectedStats);

      // Act
      const result = await controller.getMakePercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(result).toHaveLength(3);
      expect(carService.getMakePercentage).toHaveBeenCalledTimes(1);
    });

    it('should return empty array when no stats available', async () => {
      // Arrange
      carService.getMakePercentage.mockResolvedValue([]);

      // Act
      const result = await controller.getMakePercentage();

      // Assert
      expect(result).toEqual([]);
      expect(carService.getMakePercentage).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /cars/stats/model-percentage', () => {
    it('should return model percentage statistics', async () => {
      // Arrange
      const expectedStats = createMockModelPercentageStatArray(3);

      carService.getModelPercentage.mockResolvedValue(expectedStats);

      // Act
      const result = await controller.getModelPercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(result).toHaveLength(3);
      expect(carService.getModelPercentage).toHaveBeenCalledTimes(1);
    });

    it('should return empty array when no stats available', async () => {
      // Arrange
      carService.getModelPercentage.mockResolvedValue([]);

      // Act
      const result = await controller.getModelPercentage();

      // Assert
      expect(result).toEqual([]);
      expect(carService.getModelPercentage).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * POST /cars/stats/refresh - Manually refresh materialized views
   * 
   * This endpoint triggers a refresh of database materialized views
   * used for statistics. Useful for forcing stats update after bulk imports.
   */
  describe('POST /cars/stats/refresh', () => {
    /**
     * Test: Successful refresh returns stats
     * 
     * Why this test passes:
     * 1. Controller calls carStatsService.refreshMaterializedViews()
     * 2. Service refreshes views and returns duration + row counts
     * 3. Controller wraps result in success response
     * 4. Response includes refresh duration and row counts for each view
     * 
     * What we verify:
     * - Service is called to refresh views
     * - Response format includes success message, duration, and row counts
     * - All three materialized views are refreshed
     */
    it('should refresh materialized views successfully', async () => {
      // Arrange: Set up refresh result from service
      const refreshResult = {
        duration: 150, // Time taken to refresh (ms)
        rowCounts: {
          averagePrice: 10, // Rows in average price view
          makePercentage: 5, // Rows in make percentage view
          modelPercentage: 8, // Rows in model percentage view
        },
      };

      // Mock: Service successfully refreshes views
      carStatsService.refreshMaterializedViews.mockResolvedValue(refreshResult);

      // Act: Controller triggers refresh
      const result = await controller.refreshStats();

      // Assert: Verify response format and service call
      expect(result).toEqual({
        success: true, // Operation succeeded
        message: 'Materialized views refreshed successfully',
        duration: refreshResult.duration, // Time taken
        rowCounts: refreshResult.rowCounts, // Stats about refreshed data
      });
      expect(carStatsService.refreshMaterializedViews).toHaveBeenCalledTimes(1);
    });

    it('should handle errors when refreshing materialized views', async () => {
      // Arrange
      const error = new Error('Failed to refresh views');

      carStatsService.refreshMaterializedViews.mockRejectedValue(error);

      // Act & Assert
      await expect(controller.refreshStats()).rejects.toThrow('Failed to refresh views');
      expect(carStatsService.refreshMaterializedViews).toHaveBeenCalledTimes(1);
    });
  });
});
