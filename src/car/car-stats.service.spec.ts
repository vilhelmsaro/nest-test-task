import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { CarStatsService } from './car-stats.service';
import { CacheService } from '../cache/cache.service';
import {
  createMockAveragePriceStatArray,
  createMockPercentageStatArray,
  createMockModelPercentageStatArray,
} from '../../test/utils/mock-factories';

/**
 * CarStatsService Unit Tests
 * 
 * These tests verify statistics service logic:
 * - Caching behavior (cache hit vs cache miss)
 * - Database queries (materialized views and fallback)
 * - Materialized view refresh operations
 * 
 * We mock:
 * - DataSource: For database queries (both direct and transaction-based)
 * - CacheService: For Redis caching operations
 * - QueryRunner: For transaction management
 * 
 * Important: We prevent onModuleInit from running (it tries to initialize
 * materialized views which requires a real database).
 */
describe('CarStatsService', () => {
  let service: CarStatsService;
  let dataSource: jest.Mocked<DataSource>;
  let cacheService: jest.Mocked<CacheService>;
  let queryRunner: jest.Mocked<QueryRunner>;

  /**
   * Setup before each test:
   * - Creates mock QueryRunner for transactions
   * - Creates mock DataSource with query() and transaction() methods
   * - Mocks CacheService for Redis operations
   * - Prevents onModuleInit from running (would try to connect to DB)
   * 
   * Why mock onModuleInit: The real method tries to create materialized
   * views in the database, which would fail in unit tests. We replace it
   * with a no-op function.
   */
  beforeEach(async () => {
    // Create mock query runner - used inside transactions
    queryRunner = {
      query: jest.fn(), // Execute SQL queries within transaction
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
    } as any;

    // Create mock data source - handles both direct queries and transactions
    const mockDataSource = {
      query: jest.fn(), // Direct SQL queries (for count operations)
      // transaction() executes callback with queryRunner
      transaction: jest.fn((callback) => callback(queryRunner)),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: CarStatsService,
          // Use factory to create service and mock onModuleInit
          useFactory: (dataSource: DataSource, cacheService: CacheService) => {
            const service = new CarStatsService(dataSource, cacheService);
            // Mock onModuleInit to prevent database initialization in tests
            // Real onModuleInit would try to create materialized views
            service.onModuleInit = jest.fn().mockResolvedValue(undefined);
            return service;
          },
          inject: [getDataSourceToken(), CacheService],
        },
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
        {
          provide: CacheService,
          useValue: {
            get: jest.fn(), // Get from cache
            set: jest.fn(), // Set in cache
            delete: jest.fn(), // Delete from cache
          },
        },
      ],
    }).compile();

    service = module.get<CarStatsService>(CarStatsService);
    dataSource = module.get<DataSource>(getDataSourceToken()) as jest.Mocked<DataSource>;
    cacheService = module.get<CacheService>(CacheService) as jest.Mocked<CacheService>;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  /**
   * Tests for getAveragePricePerModel method
   * 
   * This method implements a cache-aside pattern:
   * 1. Check cache first (cache hit = return immediately)
   * 2. If cache miss, query materialized view
   * 3. Store result in cache
   * 4. If view fails, fallback to base table query
   */
  describe('getAveragePricePerModel', () => {
    /**
     * Test: Cache hit - return cached data
     * 
     * Why this test passes:
     * 1. cacheService.get() returns data (cache hit)
     * 2. Service returns cached data immediately
     * 3. Database query is never executed (performance optimization)
     * 
     * What we verify:
     * - Cache is checked first
     * - Cached data is returned when available
     * - Database is not queried (saves time and resources)
     * 
     * This is the fast path - most common scenario in production.
     */
    it('should return cached data when available', async () => {
      // Arrange: Cache contains data
      const cachedStats = createMockAveragePriceStatArray(3);
      // Mock: Cache has the data (cache hit)
      cacheService.get.mockResolvedValue(cachedStats);

      // Act: Service gets statistics
      const result = await service.getAveragePricePerModel();

      // Assert: Verify cache was used, database was not
      expect(result).toEqual(cachedStats); // Cached data returned
      expect(cacheService.get).toHaveBeenCalledWith('stats:average-price-per-model'); // Cache checked
      expect(dataSource.query).not.toHaveBeenCalled(); // Database NOT queried (performance!)
    });

    /**
     * Test: Cache miss - query database and cache result
     * 
     * Why this test passes:
     * 1. cacheService.get() returns null (cache miss)
     * 2. Service queries materialized view from database
     * 3. Service transforms database results (snake_case to camelCase, string to number)
     * 4. Service stores result in cache for next time
     * 5. Service returns transformed data
     * 
     * What we verify:
     * - Cache is checked first (even on miss)
     * - Database query uses materialized view (fast pre-computed stats)
     * - Data transformation happens (averageprice -> averagePrice, string -> number)
     * - Result is cached for future requests
     * 
     * Note: Database returns snake_case and strings, service converts to camelCase and numbers.
     */
    it('should query materialized view and cache result when cache miss', async () => {
      // Arrange: Cache is empty, database has data
      const mockQueryResults = [
        // Database returns snake_case and strings (PostgreSQL format)
        { make: 'toyota', model: 'corolla', averageprice: '25000.50' },
        { make: 'honda', model: 'civic', averageprice: '22000.00' },
      ];
      const expectedStats = [
        // Service transforms to camelCase and numbers (JavaScript format)
        { make: 'toyota', model: 'corolla', averagePrice: 25000.5 },
        { make: 'honda', model: 'civic', averagePrice: 22000.0 },
      ];

      // Mock: Cache miss (no data in cache)
      cacheService.get.mockResolvedValue(null);
      // Mock: Database query returns data from materialized view
      dataSource.query.mockResolvedValue(mockQueryResults);
      // Mock: Cache storage succeeds
      cacheService.set.mockResolvedValue(true);

      // Act: Service gets statistics (cache miss path)
      const result = await service.getAveragePricePerModel();

      // Assert: Verify cache miss handling
      expect(result).toEqual(expectedStats); // Transformed data returned
      expect(cacheService.get).toHaveBeenCalledWith('stats:average-price-per-model'); // Cache checked
      // Verify query uses materialized view (fast pre-computed stats)
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('car_average_price_stats'),
      );
      // Verify result is cached for next request
      expect(cacheService.set).toHaveBeenCalledWith(
        'stats:average-price-per-model',
        expectedStats,
      );
    });

    /**
     * Test: Fallback to base table when materialized view fails
     * 
     * Why this test passes:
     * 1. Cache miss (no cached data)
     * 2. Materialized view query fails (view doesn't exist or error)
     * 3. Service catches error and falls back to base table query
     * 4. Base table query succeeds and returns data
     * 5. Service returns data (but doesn't cache it - view might be broken)
     * 
     * What we verify:
     * - Service handles view errors gracefully
     * - Fallback to base table works
     * - Two queries are made (view first, then fallback)
     * 
     * This is a resilience feature - if materialized views are broken,
     * the service still works by querying the base table directly.
     */
    it('should fallback to base table query when materialized view fails', async () => {
      // Arrange: Cache miss, view fails, base table works
      const mockBaseTableResults = [
        { make: 'toyota', model: 'corolla', averageprice: '25000.50' },
      ];
      const expectedStats = [{ make: 'toyota', model: 'corolla', averagePrice: 25000.5 }];

      // Mock: Cache miss
      cacheService.get.mockResolvedValue(null);
      // Mock: First query (view) fails, second query (base table) succeeds
      dataSource.query
        .mockRejectedValueOnce(new Error('View does not exist')) // Materialized view error
        .mockResolvedValueOnce(mockBaseTableResults); // Fallback to base table

      // Act: Service gets statistics (with fallback)
      const result = await service.getAveragePricePerModel();

      // Assert: Verify fallback behavior
      expect(result).toEqual(expectedStats); // Data from fallback query
      expect(dataSource.query).toHaveBeenCalledTimes(2); // View query + fallback query
      // Verify second query uses base table (not view)
      expect(dataSource.query).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('FROM cars'), // Base table, not materialized view
      );
    });

    it('should return empty array when both queries fail', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      dataSource.query
        .mockRejectedValueOnce(new Error('View error'))
        .mockRejectedValueOnce(new Error('Base table error'));

      // Act
      const result = await service.getAveragePricePerModel();

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe('getMakePercentage', () => {
    it('should return cached data when available', async () => {
      // Arrange
      const cachedStats = createMockPercentageStatArray(3);
      cacheService.get.mockResolvedValue(cachedStats);

      // Act
      const result = await service.getMakePercentage();

      // Assert
      expect(result).toEqual(cachedStats);
      expect(cacheService.get).toHaveBeenCalledWith('stats:make-percentage');
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('should query materialized view and cache result when cache miss', async () => {
      // Arrange
      const mockQueryResults = [
        { make: 'toyota', percentage: '25.50' },
        { make: 'honda', percentage: '20.00' },
      ];
      const expectedStats = [
        { make: 'toyota', percentage: 25.5 },
        { make: 'honda', percentage: 20.0 },
      ];

      cacheService.get.mockResolvedValue(null);
      dataSource.query.mockResolvedValue(mockQueryResults);
      cacheService.set.mockResolvedValue(true);

      // Act
      const result = await service.getMakePercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(cacheService.get).toHaveBeenCalledWith('stats:make-percentage');
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('car_make_percentage_stats'),
      );
      expect(cacheService.set).toHaveBeenCalledWith('stats:make-percentage', expectedStats);
    });

    it('should fallback to base table query when materialized view fails', async () => {
      // Arrange
      const mockBaseTableResults = [{ make: 'toyota', percentage: '25.50' }];
      const expectedStats = [{ make: 'toyota', percentage: 25.5 }];

      cacheService.get.mockResolvedValue(null);
      dataSource.query
        .mockRejectedValueOnce(new Error('View error'))
        .mockResolvedValueOnce(mockBaseTableResults);

      // Act
      const result = await service.getMakePercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(dataSource.query).toHaveBeenCalledTimes(2);
    });

    it('should return empty array when both queries fail', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      dataSource.query
        .mockRejectedValueOnce(new Error('View error'))
        .mockRejectedValueOnce(new Error('Base table error'));

      // Act
      const result = await service.getMakePercentage();

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe('getModelPercentage', () => {
    it('should return cached data when available', async () => {
      // Arrange
      const cachedStats = createMockModelPercentageStatArray(3);
      cacheService.get.mockResolvedValue(cachedStats);

      // Act
      const result = await service.getModelPercentage();

      // Assert
      expect(result).toEqual(cachedStats);
      expect(cacheService.get).toHaveBeenCalledWith('stats:model-percentage');
      expect(dataSource.query).not.toHaveBeenCalled();
    });

    it('should query materialized view and cache result when cache miss', async () => {
      // Arrange
      const mockQueryResults = [
        { model: 'corolla', percentage: '15.50' },
        { model: 'civic', percentage: '12.00' },
      ];
      const expectedStats = [
        { model: 'corolla', percentage: 15.5 },
        { model: 'civic', percentage: 12.0 },
      ];

      cacheService.get.mockResolvedValue(null);
      dataSource.query.mockResolvedValue(mockQueryResults);
      cacheService.set.mockResolvedValue(true);

      // Act
      const result = await service.getModelPercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(cacheService.get).toHaveBeenCalledWith('stats:model-percentage');
      expect(dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('car_model_percentage_stats'),
      );
      expect(cacheService.set).toHaveBeenCalledWith('stats:model-percentage', expectedStats);
    });

    it('should fallback to base table query when materialized view fails', async () => {
      // Arrange
      const mockBaseTableResults = [{ model: 'corolla', percentage: '15.50' }];
      const expectedStats = [{ model: 'corolla', percentage: 15.5 }];

      cacheService.get.mockResolvedValue(null);
      dataSource.query
        .mockRejectedValueOnce(new Error('View error'))
        .mockResolvedValueOnce(mockBaseTableResults);

      // Act
      const result = await service.getModelPercentage();

      // Assert
      expect(result).toEqual(expectedStats);
      expect(dataSource.query).toHaveBeenCalledTimes(2);
    });

    it('should return empty array when both queries fail', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      dataSource.query
        .mockRejectedValueOnce(new Error('View error'))
        .mockRejectedValueOnce(new Error('Base table error'));

      // Act
      const result = await service.getModelPercentage();

      // Assert
      expect(result).toEqual([]);
    });
  });

  /**
   * Tests for refreshMaterializedViews method
   * 
   * This method:
   * 1. Refreshes all three materialized views in a transaction
   * 2. Counts rows in each view after refresh
   * 3. Invalidates cache for all stats
   * 4. Returns duration and row counts
   * 
   * Important: Refresh queries use queryRunner (in transaction),
   * count queries use dataSource directly (outside transaction).
   */
  describe('refreshMaterializedViews', () => {
    /**
     * Test: Successful refresh of all views
     * 
     * Why this test passes:
     * 1. Service starts transaction (dataSource.transaction())
     * 2. Inside transaction, refreshes 3 views using queryRunner.query()
     * 3. After transaction, counts rows using dataSource.query()
     * 4. Invalidates cache for all 3 stats keys
     * 5. Returns duration and row counts
     * 
     * What we verify:
     * - All 3 views are refreshed in correct order
     * - Row counts are fetched after refresh
     * - Cache is invalidated (next request will query fresh data)
     * - Duration is calculated (time taken for refresh)
     * 
     * Note: queryRunner.query() is used inside transaction,
     * dataSource.query() is used for count queries outside transaction.
     */
    it('should refresh all materialized views successfully', async () => {
      // Arrange: Set up row counts for each view
      const mockRowCounts = [
        { count: '10' }, // Average price view has 10 rows
        { count: '5' },  // Make percentage view has 5 rows
        { count: '8' },  // Model percentage view has 8 rows
      ];

      // Mock: Refresh queries (inside transaction, use queryRunner)
      queryRunner.query
        .mockResolvedValueOnce(undefined) // Refresh average price view
        .mockResolvedValueOnce(undefined) // Refresh make percentage view
        .mockResolvedValueOnce(undefined); // Refresh model percentage view

      // Mock: Count queries (outside transaction, use dataSource directly)
      // Note: These return arrays because PostgreSQL returns result sets
      dataSource.query
        .mockResolvedValueOnce([mockRowCounts[0]]) // Count average price rows
        .mockResolvedValueOnce([mockRowCounts[1]]) // Count make percentage rows
        .mockResolvedValueOnce([mockRowCounts[2]]); // Count model percentage rows

      // Mock: Cache invalidation succeeds
      cacheService.delete.mockResolvedValue(true);

      // Act: Service refreshes all views
      const result = await service.refreshMaterializedViews();

      // Assert: Verify refresh process
      expect(result).toEqual({
        duration: expect.any(Number), // Time taken (milliseconds)
        rowCounts: {
          averagePrice: 10, // Parsed from '10' string
          makePercentage: 5,
          modelPercentage: 8,
        },
      });
      expect(result.duration).toBeGreaterThanOrEqual(0); // Duration is non-negative
      expect(queryRunner.query).toHaveBeenCalledTimes(3); // 3 refresh queries
      expect(dataSource.query).toHaveBeenCalledTimes(3); // 3 count queries
      // Verify refresh queries use CONCURRENTLY (non-blocking)
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        1,
        'REFRESH MATERIALIZED VIEW CONCURRENTLY car_average_price_stats;',
      );
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        2,
        'REFRESH MATERIALIZED VIEW CONCURRENTLY car_make_percentage_stats;',
      );
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        3,
        'REFRESH MATERIALIZED VIEW CONCURRENTLY car_model_percentage_stats;',
      );
      // Verify cache is invalidated for all stats
      expect(cacheService.delete).toHaveBeenCalledTimes(3);
      expect(cacheService.delete).toHaveBeenCalledWith('stats:average-price-per-model');
      expect(cacheService.delete).toHaveBeenCalledWith('stats:make-percentage');
      expect(cacheService.delete).toHaveBeenCalledWith('stats:model-percentage');
    });

    it('should handle errors during refresh', async () => {
      // Arrange
      const error = new Error('Refresh failed');
      queryRunner.query.mockRejectedValueOnce(error);

      // Act & Assert
      await expect(service.refreshMaterializedViews()).rejects.toThrow('Refresh failed');
    });

    it('should calculate duration correctly', async () => {
      // Arrange
      const mockRowCounts = [{ count: '1' }, { count: '1' }, { count: '1' }];

      queryRunner.query
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined);

      // The count queries use dataSource.query, not queryRunner.query
      dataSource.query
        .mockResolvedValueOnce([mockRowCounts[0]])
        .mockResolvedValueOnce([mockRowCounts[1]])
        .mockResolvedValueOnce([mockRowCounts[2]]);

      cacheService.delete.mockResolvedValue(true);

      // Act
      const result = await service.refreshMaterializedViews();

      // Assert
      expect(result.duration).toBeGreaterThanOrEqual(0);
      expect(typeof result.duration).toBe('number');
    });
  });
});
