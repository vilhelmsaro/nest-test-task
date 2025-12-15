import { Injectable } from '@nestjs/common';
import { Car } from '../bullmq/interfaces/car-job.interface';

export class CarValidationError extends Error {
  constructor(message: string, public readonly field?: string) {
    super(message);
    this.name = 'CarValidationError';
  }
}

@Injectable()
export class CarValidationService {
  validate(car: any): asserts car is Car {
    // Check all required fields are present
    if (!car) {
      throw new CarValidationError('Car data is required');
    }

    if (car.normalizedMake === undefined || car.normalizedMake === null) {
      throw new CarValidationError(
        'normalizedMake is required',
        'normalizedMake',
      );
    }

    if (car.normalizedModel === undefined || car.normalizedModel === null) {
      throw new CarValidationError(
        'normalizedModel is required',
        'normalizedModel',
      );
    }

    if (car.year === undefined || car.year === null) {
      throw new CarValidationError('year is required', 'year');
    }

    if (car.price === undefined || car.price === null) {
      throw new CarValidationError('price is required', 'price');
    }

    if (car.location === undefined || car.location === null) {
      throw new CarValidationError('location is required', 'location');
    }

    // Type validation
    if (typeof car.normalizedMake !== 'string') {
      throw new CarValidationError(
        'normalizedMake must be a string',
        'normalizedMake',
      );
    }

    if (typeof car.normalizedModel !== 'string') {
      throw new CarValidationError(
        'normalizedModel must be a string',
        'normalizedModel',
      );
    }

    if (typeof car.location !== 'string') {
      throw new CarValidationError('location must be a string', 'location');
    }

    if (typeof car.year !== 'number') {
      throw new CarValidationError('year must be a number', 'year');
    }

    if (typeof car.price !== 'number') {
      throw new CarValidationError('price must be a number', 'price');
    }

    // Non-empty string validation (we already know these are strings from type validation above)
    if (car.normalizedMake.trim().length === 0) {
      throw new CarValidationError(
        'normalizedMake must be a non-empty string',
        'normalizedMake',
      );
    }

    if (car.normalizedModel.trim().length === 0) {
      throw new CarValidationError(
        'normalizedModel must be a non-empty string',
        'normalizedModel',
      );
    }

    if (car.location.trim().length === 0) {
      throw new CarValidationError(
        'location must be a non-empty string',
        'location',
      );
    }

    // Integer validation for year
    if (!Number.isInteger(car.year)) {
      throw new CarValidationError('year must be an integer', 'year');
    }

    // Range validation for year
    if (car.year < 1900 || car.year > 2025) {
      throw new CarValidationError(
        'year must be between 1900 and 2025 (inclusive)',
        'year',
      );
    }

    // Range validation for price
    if (car.price <= 0) {
      throw new CarValidationError('price must be greater than 0', 'price');
    }

    if (car.price >= 1000000) {
      throw new CarValidationError(
        'price must be less than 1,000,000',
        'price',
      );
    }
  }
}

