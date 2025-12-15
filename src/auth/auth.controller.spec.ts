import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { createMockService } from '../../test/utils/test-helpers';
import { createMockLoginDto } from '../../test/utils/mock-factories';

/**
 * AuthController Unit Tests
 * 
 * These tests verify that the AuthController correctly handles HTTP requests
 * and delegates business logic to AuthService. We mock AuthService to test
 * the controller in isolation without real authentication logic.
 */
describe('AuthController', () => {
  let controller: AuthController;
  let authService: jest.Mocked<AuthService>;

  /**
   * Setup before each test:
   * - Creates a mock AuthService with jest.fn() for the login method
   * - Uses NestJS Test.createTestingModule to create an isolated test module
   * - Provides the mock service instead of the real AuthService
   * - Gets instances of controller and service for testing
   * 
   * Why this works: By mocking AuthService, we can control its behavior
   * and verify the controller calls it correctly without needing real JWT tokens.
   */
  beforeEach(async () => {
    // Create a plain object mock (not Proxy) to avoid NestJS DI issues
    const mockAuthService = {
      login: jest.fn(), // Mock function that we can control in each test
    };

    // Create a test module that only includes what we need
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController], // The controller we're testing
      providers: [
        {
          provide: AuthService, // When AuthService is requested
          useValue: mockAuthService, // Use our mock instead
        },
      ],
    }).compile();

    // Get the actual instances from the compiled module
    controller = module.get<AuthController>(AuthController);
    authService = module.get<AuthService>(AuthService) as jest.Mocked<AuthService>;
  });

  /**
   * Basic sanity check: ensures the controller instance exists
   * This test passes because NestJS successfully created the controller
   * and injected the mocked AuthService.
   */
  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  /**
   * Tests for POST /auth/login endpoint
   * 
   * This endpoint is protected by LocalAuthGuard, which validates credentials
   * and attaches the user to the request. The controller then calls AuthService.login()
   * with the authenticated user to generate a JWT token.
   */
  describe('POST /auth/login', () => {
    /**
     * Test: Successful login returns access token
     * 
     * Why this test passes:
     * 1. We mock authService.login() to return a token without real JWT logic
     * 2. The controller receives a request with an authenticated user (from guard)
     * 3. Controller calls authService.login() with the user
     * 4. Controller returns the token from the service
     * 
     * What we verify:
     * - The response matches what the service returned
     * - The service was called with the correct user object
     * - The service was called exactly once (no duplicate calls)
     */
    it('should return access token on successful login', async () => {
      // Arrange: Set up test data and mock behavior
      const loginDto = createMockLoginDto(); // DTO from request body (not used in controller, but present)
      const mockUser = {
        id: 1,
        username: 'testuser',
      }; // User attached to request by LocalAuthGuard after validation
      const expectedResponse = {
        access_token: 'mock-jwt-token', // What the service should return
      };

      // Configure mock: when login() is called, return the expected token
      authService.login.mockResolvedValue(expectedResponse);

      // Act: Call the controller method as if it came from an HTTP request
      // The { user: mockUser } simulates req.user set by LocalAuthGuard
      const result = await controller.login({ user: mockUser } as any, loginDto);

      // Assert: Verify the controller behaved correctly
      expect(result).toEqual(expectedResponse); // Controller returns service response
      expect(authService.login).toHaveBeenCalledWith(mockUser); // Service called with user from guard
      expect(authService.login).toHaveBeenCalledTimes(1); // No duplicate calls
    });

    /**
     * Test: Controller passes the correct user to the service
     * 
     * Why this test passes:
     * - We use a different user to verify the controller doesn't hardcode values
     * - The controller extracts req.user and passes it to the service
     * - The service receives exactly what was in the request
     * 
     * What we verify:
     * - The service is called with the user from the request, not a hardcoded value
     * - Different users result in different service calls
     */
    it('should call authService.login with the user from request', async () => {
      // Arrange: Use different user data to verify controller doesn't hardcode
      const loginDto = createMockLoginDto();
      const mockUser = {
        id: 2,
        username: 'anotheruser', // Different user to verify controller passes it through
      };
      const expectedResponse = {
        access_token: 'another-mock-token',
      };

      authService.login.mockResolvedValue(expectedResponse);

      // Act: Controller should extract user from request
      const result = await controller.login({ user: mockUser } as any, loginDto);

      // Assert: Verify the exact user object was passed to service
      expect(result).toEqual(expectedResponse);
      expect(authService.login).toHaveBeenCalledWith(mockUser); // User from request, not hardcoded
    });

    /**
     * Test: Controller properly propagates service errors
     * 
     * Why this test passes:
     * - When the service throws an error, the controller doesn't catch it
     * - NestJS exception filters will handle it (but that's integration testing)
     * - The error bubbles up as expected
     * 
     * What we verify:
     * - Errors from the service are not swallowed by the controller
     * - The service was still called (error happened after the call)
     */
    it('should handle login service errors', async () => {
      // Arrange: Simulate a service failure
      const loginDto = createMockLoginDto();
      const mockUser = {
        id: 1,
        username: 'testuser',
      };
      const error = new Error('Login failed'); // Simulate service error

      // Configure mock to throw error when called
      authService.login.mockRejectedValue(error);

      // Act & Assert: Verify error propagates correctly
      // The controller doesn't catch errors, so they bubble up
      await expect(controller.login({ user: mockUser } as any, loginDto)).rejects.toThrow(
        'Login failed',
      );
      // Verify service was still called before error occurred
      expect(authService.login).toHaveBeenCalledWith(mockUser);
    });
  });
});
