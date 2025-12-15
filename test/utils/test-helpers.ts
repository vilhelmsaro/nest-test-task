import { Repository } from 'typeorm';
import { getRepositoryToken } from '@nestjs/typeorm';

/**
 * Creates a mock TypeORM repository with all common methods
 */
export function createMockRepository<T>(): jest.Mocked<Repository<T>> {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    remove: jest.fn(),
    count: jest.fn(),
    query: jest.fn(),
    manager: {} as any,
    metadata: {} as any,
    target: {} as any,
    createQueryBuilder: jest.fn(),
    hasId: jest.fn(),
    getId: jest.fn(),
    createQueryRunner: jest.fn(),
  } as any;
}

/**
 * Creates a mock service with all methods as jest.fn()
 * Useful for services where you want to mock all methods
 */
export function createMockService<T>(): jest.Mocked<T> {
  return new Proxy({} as jest.Mocked<T>, {
    get: (target, prop) => {
      if (!(prop in target)) {
        target[prop as keyof T] = jest.fn() as any;
      }
      return target[prop as keyof T];
    },
  });
}

/**
 * Helper to get repository token for testing
 */
export function getMockRepositoryToken(entity: any): string | Function {
  return getRepositoryToken(entity);
}
