import { Car } from '../../src/car/entities/car.entity';
import { User } from '../../src/auth/entities/user.entity';
import { CreateCarDto } from '../../src/car/dto/create-car.dto';
import { UpdateCarDto } from '../../src/car/dto/update-car.dto';
import { LoginDto } from '../../src/auth/dto/login.dto';
import { BulkCreateCarDto } from '../../src/car/dto/bulk-create-car.dto';
import { AveragePriceStat, PercentageStat } from '../../src/car/car-stats.service';

/**
 * Creates a mock Car entity with default or overridden values
 */
export function createMockCar(overrides?: Partial<Car>): Car {
  const now = new Date();
  return {
    id: 1,
    normalizedMake: 'toyota',
    normalizedModel: 'corolla',
    year: 2020,
    price: 25000.5,
    location: 'New York',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/**
 * Creates an array of mock Car entities
 */
export function createMockCarArray(count: number = 3, overrides?: Partial<Car>): Car[] {
  return Array.from({ length: count }, (_, index) =>
    createMockCar({
      id: index + 1,
      ...overrides,
    }),
  );
}

/**
 * Creates a mock CreateCarDto with default or overridden values
 */
export function createMockCreateCarDto(overrides?: Partial<CreateCarDto>): CreateCarDto {
  return {
    normalizedMake: 'toyota',
    normalizedModel: 'corolla',
    year: 2020,
    price: 25000.5,
    location: 'New York',
    ...overrides,
  };
}

/**
 * Creates a mock UpdateCarDto with default or overridden values
 */
export function createMockUpdateCarDto(overrides?: Partial<UpdateCarDto>): UpdateCarDto {
  return {
    price: 23000,
    ...overrides,
  };
}

/**
 * Creates a mock BulkCreateCarDto with default or overridden values
 */
export function createMockBulkCreateCarDto(
  carCount: number = 2,
  overrides?: Partial<CreateCarDto>,
): BulkCreateCarDto {
  return {
    cars: Array.from({ length: carCount }, (_, index) =>
      createMockCreateCarDto({
        normalizedMake: `make${index + 1}`,
        normalizedModel: `model${index + 1}`,
        ...overrides,
      }),
    ),
  };
}

/**
 * Creates a mock User entity with default or overridden values
 */
export function createMockUser(overrides?: Partial<User>): User {
  const now = new Date();
  return {
    id: 1,
    username: 'testuser',
    password: '$2b$10$hashedpassword', // bcrypt hash
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/**
 * Creates a mock LoginDto with default or overridden values
 */
export function createMockLoginDto(overrides?: Partial<LoginDto>): LoginDto {
  return {
    username: 'testuser',
    password: 'password123',
    ...overrides,
  };
}

/**
 * Creates a mock AveragePriceStat with default or overridden values
 */
export function createMockAveragePriceStat(
  overrides?: Partial<AveragePriceStat>,
): AveragePriceStat {
  return {
    make: 'toyota',
    model: 'corolla',
    averagePrice: 25000.5,
    ...overrides,
  };
}

/**
 * Creates an array of mock AveragePriceStat
 */
export function createMockAveragePriceStatArray(
  count: number = 3,
): AveragePriceStat[] {
  return Array.from({ length: count }, (_, index) =>
    createMockAveragePriceStat({
      make: `make${index + 1}`,
      model: `model${index + 1}`,
      averagePrice: (index + 1) * 10000,
    }),
  );
}

/**
 * Creates a mock PercentageStat with default or overridden values
 */
export function createMockPercentageStat(overrides?: Partial<PercentageStat>): PercentageStat {
  return {
    make: 'toyota',
    percentage: 25.5,
    ...overrides,
  };
}

/**
 * Creates an array of mock PercentageStat
 */
export function createMockPercentageStatArray(count: number = 3): PercentageStat[] {
  return Array.from({ length: count }, (_, index) =>
    createMockPercentageStat({
      make: `make${index + 1}`,
      percentage: (index + 1) * 10,
    }),
  );
}

/**
 * Creates a mock PercentageStat for model (without make)
 */
export function createMockModelPercentageStat(
  overrides?: Partial<PercentageStat>,
): PercentageStat {
  return {
    model: 'corolla',
    percentage: 15.5,
    ...overrides,
  };
}

/**
 * Creates an array of mock PercentageStat for models
 */
export function createMockModelPercentageStatArray(count: number = 3): PercentageStat[] {
  return Array.from({ length: count }, (_, index) =>
    createMockModelPercentageStat({
      model: `model${index + 1}`,
      percentage: (index + 1) * 5,
    }),
  );
}
