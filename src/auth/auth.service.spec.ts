import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from './entities/user.entity';
import { createMockRepository } from '../../test/utils/test-helpers';
import { createMockUser } from '../../test/utils/mock-factories';

/**
 * AuthService Unit Tests
 * 
 * These tests verify the business logic of authentication:
 * - User validation (checking username/password)
 * - JWT token generation
 * 
 * We mock:
 * - UserRepository: To avoid real database calls
 * - JwtService: To avoid real JWT token generation
 * - bcrypt: To avoid slow password hashing in tests
 */

// Mock bcrypt module at the top level - Jest replaces the entire module
jest.mock('bcrypt');
const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: jest.Mocked<any>;
  let jwtService: JwtService;

  /**
   * Setup before each test:
   * - Creates real AuthService instance (we're testing its logic)
   * - Mocks UserRepository (database) to return controlled data
   * - Mocks JwtService to return predictable tokens
   * - Resets all mocks to ensure test isolation
   * 
   * Why this works: We test the service's logic while controlling
   * all external dependencies (database, JWT, password hashing).
   */
  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService, // Real service - we're testing its logic
        {
          provide: getRepositoryToken(User), // TypeORM repository token
          useValue: createMockRepository<User>(), // Mock repository with jest.fn() methods
        },
        {
          provide: JwtService, // JWT service for token generation
          useValue: {
            sign: jest.fn(), // Mock JWT signing - returns predictable tokens
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    userRepository = module.get(getRepositoryToken(User));
    jwtService = module.get<JwtService>(JwtService) as jest.Mocked<JwtService>;

    // Reset mocks between tests to ensure isolation
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  /**
   * Tests for validateUser method
   * 
   * This method:
   * 1. Looks up user by username in database
   * 2. Compares provided password with stored hash using bcrypt
   * 3. Returns user without password if valid, null if invalid
   */
  describe('validateUser', () => {
    /**
     * Test: Valid credentials return user without password
     * 
     * Why this test passes:
     * 1. Repository mock returns a user (user exists)
     * 2. bcrypt.compare mock returns true (password matches)
     * 3. Service removes password from returned object
     * 4. Service returns user object with id and username
     * 
     * What we verify:
     * - User is found in database
     * - Password is compared correctly
     * - Password is removed from response (security)
     * - Other user fields are preserved
     */
    it('should return user without password when credentials are valid', async () => {
      // Arrange: Set up valid user scenario
      const username = 'testuser';
      const password = 'password123'; // Plain text password from request
      const hashedPassword = '$2b$10$hashedpassword'; // Stored hash in database
      const mockUser = createMockUser({
        username,
        password: hashedPassword, // User in database has hashed password
      });

      // Mock: Repository finds the user
      userRepository.findOne.mockResolvedValue(mockUser);
      // Mock: bcrypt confirms password matches hash
      mockedBcrypt.compare.mockResolvedValue(true as never);

      // Act: Service validates credentials
      const result = await service.validateUser(username, password);

      // Assert: Verify correct behavior
      expect(result).toBeDefined(); // User was found and validated
      expect(result.password).toBeUndefined(); // Password removed for security
      expect(result.id).toBe(mockUser.id); // Other fields preserved
      expect(result.username).toBe(mockUser.username);
      // Verify correct database query
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { username } });
      // Verify password comparison was done
      expect(mockedBcrypt.compare).toHaveBeenCalledWith(password, hashedPassword);
    });

    /**
     * Test: Non-existent user returns null
     * 
     * Why this test passes:
     * - Repository returns null (user doesn't exist)
     * - Service immediately returns null without checking password
     * - bcrypt is never called (optimization - no need to hash if user doesn't exist)
     * 
     * What we verify:
     * - Service handles missing users gracefully
     * - Password comparison is skipped when user not found (performance)
     */
    it('should return null when user is not found', async () => {
      // Arrange: User doesn't exist in database
      const username = 'nonexistent';
      const password = 'password123';

      // Mock: Repository returns null (user not found)
      userRepository.findOne.mockResolvedValue(null);

      // Act: Service tries to validate
      const result = await service.validateUser(username, password);

      // Assert: Service returns null and skips password check
      expect(result).toBeNull(); // No user found
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { username } });
      // Important: Password comparison skipped when user not found (security best practice)
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    /**
     * Test: Wrong password returns null
     * 
     * Why this test passes:
     * - User exists in database
     * - bcrypt.compare returns false (password doesn't match)
     * - Service returns null instead of user
     * 
     * What we verify:
     * - Service correctly handles wrong passwords
     * - User lookup happens first, then password check
     * - Invalid credentials don't expose user information
     */
    it('should return null when password is incorrect', async () => {
      // Arrange: User exists but password is wrong
      const username = 'testuser';
      const password = 'wrongpassword'; // Incorrect password
      const hashedPassword = '$2b$10$hashedpassword';
      const mockUser = createMockUser({
        username,
        password: hashedPassword,
      });

      // Mock: User found, but password doesn't match
      userRepository.findOne.mockResolvedValue(mockUser);
      mockedBcrypt.compare.mockResolvedValue(false as never); // Password mismatch

      // Act: Service validates
      const result = await service.validateUser(username, password);

      // Assert: Service rejects invalid password
      expect(result).toBeNull(); // Invalid credentials return null
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { username } });
      // Password was checked even though it was wrong
      expect(mockedBcrypt.compare).toHaveBeenCalledWith(password, hashedPassword);
    });

    it('should handle database errors', async () => {
      // Arrange
      const username = 'testuser';
      const password = 'password123';
      const error = new Error('Database error');

      userRepository.findOne.mockRejectedValue(error);

      // Act & Assert
      await expect(service.validateUser(username, password)).rejects.toThrow('Database error');
    });
  });

  /**
   * Tests for login method
   * 
   * This method:
   * 1. Takes an authenticated user (already validated by validateUser)
   * 2. Creates JWT payload with user info
   * 3. Signs the token using JwtService
   * 4. Returns token in standard format { access_token: "..." }
   */
  describe('login', () => {
    /**
     * Test: Login generates JWT token with correct payload
     * 
     * Why this test passes:
     * 1. Service creates payload with username and user id (sub)
     * 2. JwtService.sign() is called with this payload
     * 3. Service wraps token in { access_token: "..." } format
     * 
     * What we verify:
     * - Token is generated and returned
     * - Payload contains correct user information
     * - Response format matches API contract
     */
    it('should return access token with correct payload', async () => {
      // Arrange: User is already authenticated (passed validateUser)
      const mockUser = {
        id: 1,
        username: 'testuser',
      };
      const expectedToken = 'mock-jwt-token'; // What JWT service will return
      const expectedPayload = { username: mockUser.username, sub: mockUser.id }; // JWT payload structure

      // Mock: JWT service returns a token when sign() is called
      (jwtService.sign as jest.Mock).mockReturnValue(expectedToken);

      // Act: Service generates token for authenticated user
      const result = await service.login(mockUser);

      // Assert: Verify token generation
      expect(result).toEqual({
        access_token: expectedToken, // Standard OAuth2/JWT response format
      });
      // Verify JWT was created with correct user data
      expect(jwtService.sign).toHaveBeenCalledWith(expectedPayload);
      expect(jwtService.sign).toHaveBeenCalledTimes(1); // Called exactly once
    });

    /**
     * Test: JWT payload only includes username and id, ignores extra fields
     * 
     * Why this test passes:
     * - Service extracts only username and id from user object
     * - Extra fields (like email) are not included in JWT payload
     * - This prevents token bloat and follows JWT best practices
     * 
     * What we verify:
     * - Payload structure is consistent (username + sub)
     * - Only necessary data is included in token
     */
    it('should create correct JWT payload with user data', async () => {
      // Arrange: User has extra fields that shouldn't be in token
      const mockUser = {
        id: 42,
        username: 'anotheruser',
        email: 'test@example.com', // Extra field should be ignored
      };
      const expectedToken = 'another-token';

      (jwtService.sign as jest.Mock).mockReturnValue(expectedToken);

      // Act: Service creates token
      const result = await service.login(mockUser);

      // Assert: Only username and id are in payload, email is ignored
      expect(result.access_token).toBe(expectedToken);
      // Verify payload only contains username and sub (id), not email
      expect(jwtService.sign).toHaveBeenCalledWith({
        username: mockUser.username,
        sub: mockUser.id, // 'sub' is JWT standard for subject (user ID)
      });
    });

    /**
     * Test: JWT service errors propagate correctly
     * 
     * Why this test passes:
     * - When JwtService.sign() throws, the error bubbles up
     * - Service doesn't catch the error (let NestJS handle it)
     * - Error message is preserved
     * 
     * What we verify:
     * - Errors from JWT service are not swallowed
     * - Error handling works correctly
     */
    it('should handle JWT service errors', async () => {
      // Arrange: Simulate JWT service failure
      const mockUser = {
        id: 1,
        username: 'testuser',
      };
      const error = new Error('JWT signing failed'); // Simulate JWT error

      // Mock: JWT service throws error
      (jwtService.sign as jest.Mock).mockImplementation(() => {
        throw error;
      });

      // Act & Assert: Verify error propagates
      await expect(service.login(mockUser)).rejects.toThrow('JWT signing failed');
    });
  });
});
