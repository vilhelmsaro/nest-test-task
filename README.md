# Car Data Management Backend

A NestJS backend application for managing car data with authentication, CRUD operations, and statistics endpoints.

## Features

- 🔐 JWT-based authentication
- 🚗 Car CRUD operations
- 📊 Statistics endpoints (average price, percentage distribution)
- 📝 Swagger API documentation
- ✅ Input validation with class-validator
- 🗄️ PostgreSQL database with TypeORM
- 📥 High-volume data ingestion endpoint

## Prerequisites

### For Docker Compose (Recommended)
- Docker (v20.10 or higher)
- Docker Compose (v2.0 or higher)

### For Local Development
- Node.js (v18 or higher)
- PostgreSQL (v12 or higher)
- npm or yarn

## Quick Start with Docker Compose

This is the recommended way to run the application. Follow these steps:

### Step 1: Clone the Repository
```bash
git clone <repository-url>
cd nest-test-task
```

### Step 2: Create Environment File
Copy the example environment file:
```bash
cp .env.example .env
```

The `.env` file is now ready to use with default values. You can modify it if needed, but the defaults will work for basic setup.

**Important**: If you plan to connect to an external seeder service, ensure the `SEEDER_NETWORK_NAME` in your `.env` matches the network name used by the seeder service.

### Step 3: Create Docker Network (if connecting to seeder service)
**Note**: This step is only needed if you're starting the consumer service BEFORE the seeder service, or if you encounter a "network not found" error.

**Note**: Also, it is not recommended to start this service first, as you will see, there is a known issue about that part in the end of this file.


If the seeder service is already running and has created the network, you can skip this step. The consumer service will automatically connect to the existing network.

If you need to create the network manually (e.g., starting consumer first, or troubleshooting), run:

```bash
docker network create seeder-network
```

**Typical workflow**: Start the seeder service first, which will create the network. Then start this consumer service, which will connect to the existing network automatically.

### Step 4: Start the Services
Start all services using Docker Compose:
```bash
docker-compose -f docker-compose.consumer.yml up -d
```

This command will:
- Build the application Docker image (first time only, or when code changes)
- Start PostgreSQL database
- Start Redis cache
- Start the consumer application
- Wait for all services to be healthy before starting the consumer

**First-time setup**: The first time you run this command, it may take a few minutes to download Docker images and build the application. Subsequent starts will be much faster.

### Step 5: Verify the Services
Check that all containers are running:
```bash
docker-compose -f docker-compose.consumer.yml ps
```

You should see three services running:
- `car-consumer` (the main application)
- `car-consumer-postgres` (PostgreSQL database)
- `car-consumer-redis-cache` (Redis cache)

### Step 6: Check Application Logs
View the application logs to ensure everything started correctly:
```bash
docker-compose -f docker-compose.consumer.yml logs -f consumer
```

Wait until you see a message indicating the application is running (typically something like "Nest application successfully started").

### Step 7: Access the Application
Once the services are up and running, you can access:

- **API Documentation (Swagger)**: http://localhost:3000/api/docs
- **Health Check**: The application will be available at http://localhost:3000

### Step 8: Stop the Services (when needed)
To stop all services:
```bash
docker-compose -f docker-compose.consumer.yml down
```

To stop and remove all volumes (this will delete all data):
```bash
docker-compose -f docker-compose.consumer.yml down -v
```

## Local Development Setup

If you prefer to run the application locally without Docker:

1. Clone the repository:
```bash
git clone <repository-url>
cd nest-test-task
```

2. Set up environment variables:
Create a `.env` file in the root directory:
```env
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=car_db
DB_SYNCHRONIZE=true

# JWT Configuration
JWT_SECRET=your-secret-key-change-in-production

# Application
PORT=3000
NODE_ENV=development
```

3. Create the PostgreSQL database:
```bash
createdb car_db
```

4. Start the application:
```bash
# Development mode
npm run start:dev

# Production mode
npm run build
npm run start:prod
```

## Default User Credentials

After starting the application with Docker Compose, a default user is automatically created (if it doesn't already exist) with the following credentials:

- **Username**: `admin@example.com` (configurable via `DEFAULT_USER_USERNAME` in `.env`)
- **Password**: `change-me-in-production` (configurable via `DEFAULT_USER_PASSWORD` in `.env`)

**⚠️ Security Warning**: Change these credentials in production! Update the `DEFAULT_USER_USERNAME` and `DEFAULT_USER_PASSWORD` values in your `.env` file before deploying to production.

## API Documentation

Once the application is running, access Swagger documentation at:
- http://localhost:3000/api/docs

You can test the API endpoints directly from the Swagger UI. Make sure to:
1. First, login at `/auth/login` to get a JWT token
2. Click the "Authorize" button in Swagger UI
3. Enter: `Bearer <your-jwt-token>`
4. Now you can test the protected endpoints

## API Endpoints

### Authentication
- `POST /auth/login` - Login with username and password

### Cars (Protected - requires JWT token)
- `POST /cars` - Create a new car
- `GET /cars` - Get all cars
- `GET /cars/:id` - Get a car by ID
- `PATCH /cars/:id` - Update a car
- `DELETE /cars/:id` - Delete a car
- `POST /cars/ingest` - Bulk ingest car data (for data seeder)

### Statistics (Protected - requires JWT token)
- `GET /cars/stats/average-price-per-model` - Average price per model (grouped by make + model)
- `GET /cars/stats/make-percentage` - Percentage distribution per make
- `GET /cars/stats/model-percentage` - Percentage distribution per model
- `POST /cars/stats/refresh` - Manually refresh materialized views for statistics

## Project Structure

```
src/
├── auth/                 # Authentication module
│   ├── dto/             # Data transfer objects
│   ├── entities/        # User entity
│   ├── guards/          # JWT and Local auth guards
│   ├── strategies/      # Passport strategies
│   ├── auth.controller.ts
│   ├── auth.service.ts
│   └── auth.module.ts
├── car/                 # Car module
│   ├── dto/             # Data transfer objects
│   ├── entities/        # Car entity
│   ├── car.controller.ts
│   ├── car.service.ts
│   └── car.module.ts
├── app.module.ts        # Root module
└── main.ts             # Application entry point
```

## Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Test coverage
npm run test:cov
```

## Data Seeder Integration

The application includes a bulk ingestion endpoint (`POST /cars/ingest`) designed to receive data from the seeder project. The endpoint accepts an array of car objects and can handle high-volume data ingestion (approximately 2000 cars/minute).

Example request:
```json
{
  "cars": [
    {
      "normalizedMake": "toyota",
      "normalizedModel": "corolla",
      "year": 2020,
      "price": 25000,
      "location": "New York"
    }
  ]
}
```

### Docker Network Setup

To connect this consumer service with the seeder service via Docker, both projects must use the same Docker network name. The network name is configurable via the `SEEDER_NETWORK_NAME` environment variable (defaults to `seeder-network`).

**For the seeder project**, ensure its `docker-compose.yml` explicitly sets the network name to avoid Docker Compose's automatic prefixing:

```yaml
networks:
  seeder-network:
    name: seeder-network  # Explicit name to avoid directory-based prefixing
    driver: bridge
```

**For this consumer project**, the network is already configured to use `seeder-network` by default. You can override it in your `.env` file if needed:

```env
SEEDER_NETWORK_NAME=seeder-network
```

This setup allows both projects to work together regardless of their directory names or Docker Compose project names.

## Development

```bash
# Watch mode
npm run start:dev

# Debug mode
npm run start:debug

# Linting
npm run lint

# Format code
npm run format
```

## Docker Compose Troubleshooting

### Issue: Network "seeder-network" not found
**Error**: `network seeder-network not found`

**Solution**: Create the network manually:
```bash
docker network create seeder-network
```

### Issue: Port already in use
**Error**: `Bind for 0.0.0.0:3000 failed: port is already allocated`

**Solution**: Either stop the service using port 3000, or change the port in your `.env` file:
```env
PORT=3001
```

Then update the docker-compose port mapping or restart with the new port.

### Issue: Database connection errors
**Error**: `Unable to connect to the database`

**Solution**: 
1. Check that PostgreSQL container is healthy: `docker-compose -f docker-compose.consumer.yml ps`
2. Wait a few seconds for PostgreSQL to fully initialize
3. Check PostgreSQL logs: `docker-compose -f docker-compose.consumer.yml logs postgres`

### Issue: Application won't start
**Solution**: 
1. Check application logs: `docker-compose -f docker-compose.consumer.yml logs consumer`
2. Verify all environment variables are set correctly in `.env`
3. Ensure the Docker image built successfully: `docker-compose -f docker-compose.consumer.yml build`

### Issue: Cannot connect to Redis Sentinel
**Note**: The application expects Redis Sentinel to be available on the `seeder-network`. If you're not using a seeder service with Redis Sentinel, you may need to adjust the Redis configuration or run a standalone Redis instance.

## Notes

- The application uses TypeORM's `synchronize: false` by default in Docker (production mode). Set `DB_SYNCHRONIZE=true` in `.env` only for development/testing.
- In production, use database migrations instead of `synchronize: true`.
- JWT tokens expire after 24 hours by default.
- All car routes are protected with JWT authentication.
- Input validation is handled automatically via class-validator decorators.

## Known Issues

### BullMQ Worker Reconnection After Seeder Service Restart

**Issue**: When the seeder service is stopped and restarted (simulating a production failure scenario), the consumer service's BullMQ Worker does not automatically reconnect to Redis/BullMQ. The worker continues to show connection errors and requires a manual restart of the consumer service to resume processing jobs.

**Current Status**: This issue has been identified but not addressed in the current implementation due to time constraints for task submission.

**Potential Solution**: If automatic reconnection cannot be achieved through BullMQ/ioredis configuration improvements, an alternative approach would be to implement a health check endpoint in the consumer service that the seeder service can ping after restarting. This ping could trigger a reconnection attempt or worker restart in the consumer service.

**Workaround**: Manually restart the consumer service after the seeder service has been restarted.

## License

MIT

