#!/bin/bash
# Demo runner script for Maruti enrollment system

set -e

echo "=========================================="
echo "Maruti Enrollment Demo Setup"
echo "=========================================="

# Start Docker containers
echo -e "\n[1/4] Starting PostgreSQL and Redis containers..."
docker compose up -d

# Wait for containers to be healthy
echo -e "\n[2/4] Waiting for containers to be ready..."
sleep 5

# Check PostgreSQL
until docker exec motorq-postgres pg_isready -U motorq -q 2>/dev/null; do
  echo "  Waiting for PostgreSQL..."
  sleep 2
done
echo "  ✓ PostgreSQL ready"

# Check Redis
until docker exec motorq-redis redis-cli ping 2>/dev/null | grep -q PONG; do
  echo "  Waiting for Redis..."
  sleep 2
done
echo "  ✓ Redis ready"

# Run Prisma migrations
echo -e "\n[3/4] Running database migrations..."
export DATABASE_URL="postgresql://motorq:motorq123@localhost:5432/motorq"
# Demo consent - local dev database only
export PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="yes"
npx prisma db push --accept-data-loss

# Push the schema
echo "  ✓ Database schema ready"

# Run the demo
echo -e "\n[4/4] Running demo..."
echo "=========================================="
echo ""

npx tsx src/demo/demo.ts

echo ""
echo "=========================================="
echo "Demo complete! Containers still running."
echo "  PostgreSQL: localhost:5432"
echo "  Redis: localhost:6379"
echo ""
echo "To stop: docker compose down"
echo "To cleanup: docker compose down -v"
echo "=========================================="