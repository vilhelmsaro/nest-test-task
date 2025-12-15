#!/bin/bash

# Script to delete all data from the cars table in PostgreSQL
# Usage: ./delete-cars.sh

set -e

# Track if we started docker compose (so we can stop it later)
STARTED_DOCKER_COMPOSE=false
DOCKER_COMPOSE_FILE="docker-compose.consumer.yml"

# Default values (can be overridden by environment variables)
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USERNAME="${DB_USERNAME:-${POSTGRES_USER:-postgres}}"
DB_PASSWORD="${DB_PASSWORD:-${POSTGRES_PASSWORD:-postgres}}"
DB_NAME="${DB_NAME:-${POSTGRES_DB:-car_db}}"

# Check if running in Docker and adjust host accordingly
if [ -f /.dockerenv ] || [ -n "${DOCKER_CONTAINER}" ]; then
  DB_HOST="${DB_HOST:-postgres}"
else
  # If not in Docker, check if we should connect to Docker container
  if docker ps --format '{{.Names}}' | grep -q "^car-consumer-postgres$"; then
    echo "Detected Docker container 'car-consumer-postgres'. Using docker exec..."
    docker exec -i car-consumer-postgres psql -U "${DB_USERNAME}" -d "${DB_NAME}" <<EOF
TRUNCATE TABLE cars CASCADE;
EOF
    echo "✓ Successfully deleted all data from cars table"
    exit 0
  fi
fi

# Check if psql is available, if not try docker exec as fallback
if ! command -v psql &> /dev/null; then
  # psql not found, try to use docker exec instead
  if docker ps --format '{{.Names}}' | grep -q "postgres"; then
    POSTGRES_CONTAINER=$(docker ps --format '{{.Names}}' | grep "postgres" | head -n 1)
    echo "psql not found. Using docker exec with container '${POSTGRES_CONTAINER}'..."
    docker exec -i "${POSTGRES_CONTAINER}" psql -U "${DB_USERNAME}" -d "${DB_NAME}" -c "TRUNCATE TABLE cars CASCADE;"
    if [ $? -eq 0 ]; then
      echo "✓ Successfully deleted all data from cars table"
      exit 0
    else
      echo "✗ Failed to delete data from cars table"
      exit 1
    fi
  else
    # No PostgreSQL container found, try to start docker compose
    if [ -f "${DOCKER_COMPOSE_FILE}" ]; then
      echo "No PostgreSQL container detected. Starting docker compose..."
      if command -v docker-compose &> /dev/null; then
        docker-compose -f "${DOCKER_COMPOSE_FILE}" up -d postgres
      elif docker compose version &> /dev/null; then
        docker compose -f "${DOCKER_COMPOSE_FILE}" up -d postgres
      else
        echo "✗ Error: docker-compose or docker compose not found"
        exit 1
      fi
      STARTED_DOCKER_COMPOSE=true
      
      # Wait for PostgreSQL to be ready
      echo "Waiting for PostgreSQL to be ready..."
      max_attempts=30
      attempt=0
      while [ $attempt -lt $max_attempts ]; do
        if docker ps --format '{{.Names}}' | grep -q "postgres"; then
          POSTGRES_CONTAINER=$(docker ps --format '{{.Names}}' | grep "postgres" | head -n 1)
          if docker exec "${POSTGRES_CONTAINER}" pg_isready -U "${DB_USERNAME}" &> /dev/null; then
            echo "PostgreSQL is ready!"
            break
          fi
        fi
        attempt=$((attempt + 1))
        sleep 1
      done
      
      if [ $attempt -eq $max_attempts ]; then
        echo "✗ Error: PostgreSQL failed to start within ${max_attempts} seconds"
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 1
      fi
      
      # Now try to use docker exec
      POSTGRES_CONTAINER=$(docker ps --format '{{.Names}}' | grep "postgres" | head -n 1)
      echo "Using docker exec with container '${POSTGRES_CONTAINER}'..."
      docker exec -i "${POSTGRES_CONTAINER}" psql -U "${DB_USERNAME}" -d "${DB_NAME}" -c "TRUNCATE TABLE cars CASCADE;"
      if [ $? -eq 0 ]; then
        echo "✓ Successfully deleted all data from cars table"
        # Stop docker compose if we started it
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 0
      else
        echo "✗ Failed to delete data from cars table"
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 1
      fi
    else
      echo "✗ Error: psql command not found, no PostgreSQL Docker container detected, and ${DOCKER_COMPOSE_FILE} not found."
      echo "  Please either:"
      echo "  1. Install PostgreSQL client tools (psql), or"
      echo "  2. Ensure a PostgreSQL Docker container is running, or"
      echo "  3. Ensure ${DOCKER_COMPOSE_FILE} exists in the current directory"
      exit 1
    fi
  fi
fi

# Export password for psql
export PGPASSWORD="${DB_PASSWORD}"

# Delete all data from cars table
echo "Connecting to PostgreSQL at ${DB_HOST}:${DB_PORT}..."
echo "Database: ${DB_NAME}, User: ${DB_USERNAME}"
echo ""
echo "Deleting all data from cars table..."

# Temporarily disable set -e to handle connection errors gracefully
set +e
# Try to connect with psql
psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USERNAME}" -d "${DB_NAME}" -c "TRUNCATE TABLE cars CASCADE;" 2>/dev/null
PSQL_EXIT_CODE=$?
set -e

if [ $PSQL_EXIT_CODE -ne 0 ]; then
  # Connection failed, if connecting to localhost, try starting docker compose
  if [ "${DB_HOST}" = "localhost" ] || [ "${DB_HOST}" = "127.0.0.1" ]; then
    if [ -f "${DOCKER_COMPOSE_FILE}" ] && [ "$STARTED_DOCKER_COMPOSE" = false ]; then
      echo "Connection to localhost failed. Starting docker compose..."
      if command -v docker-compose &> /dev/null; then
        docker-compose -f "${DOCKER_COMPOSE_FILE}" up -d postgres
      elif docker compose version &> /dev/null; then
        docker compose -f "${DOCKER_COMPOSE_FILE}" up -d postgres
      else
        echo "✗ Error: docker-compose or docker compose not found"
        exit 1
      fi
      STARTED_DOCKER_COMPOSE=true
      
      # Wait for PostgreSQL to be ready
      echo "Waiting for PostgreSQL to be ready..."
      max_attempts=30
      attempt=0
      while [ $attempt -lt $max_attempts ]; do
        if docker ps --format '{{.Names}}' | grep -q "postgres"; then
          POSTGRES_CONTAINER=$(docker ps --format '{{.Names}}' | grep "postgres" | head -n 1)
          if docker exec "${POSTGRES_CONTAINER}" pg_isready -U "${DB_USERNAME}" &> /dev/null; then
            echo "PostgreSQL is ready!"
            break
          fi
        fi
        attempt=$((attempt + 1))
        sleep 1
      done
      
      if [ $attempt -eq $max_attempts ]; then
        echo "✗ Error: PostgreSQL failed to start within ${max_attempts} seconds"
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 1
      fi
      
      # Try again with psql (now that DB is running)
      set +e
      psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USERNAME}" -d "${DB_NAME}" -c "TRUNCATE TABLE cars CASCADE;"
      PSQL_EXIT_CODE=$?
      set -e
      
      if [ $PSQL_EXIT_CODE -eq 0 ]; then
        echo "✓ Successfully deleted all data from cars table"
        # Stop docker compose if we started it
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 0
      else
        echo "✗ Failed to delete data from cars table"
        if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
          echo "Stopping docker compose..."
          if command -v docker-compose &> /dev/null; then
            docker-compose -f "${DOCKER_COMPOSE_FILE}" down
          else
            docker compose -f "${DOCKER_COMPOSE_FILE}" down
          fi
        fi
        exit 1
      fi
    else
      echo "✗ Failed to delete data from cars table"
      exit 1
    fi
  else
    echo "✗ Failed to delete data from cars table"
    exit 1
  fi
else
  echo "✓ Successfully deleted all data from cars table"
  # Stop docker compose if we started it (shouldn't happen here, but just in case)
  if [ "$STARTED_DOCKER_COMPOSE" = true ]; then
    echo "Stopping docker compose..."
    if command -v docker-compose &> /dev/null; then
      docker-compose -f "${DOCKER_COMPOSE_FILE}" down
    else
      docker compose -f "${DOCKER_COMPOSE_FILE}" down
    fi
  fi
fi



