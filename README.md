# Fleet Car Enrollment System

A fault-tolerant, batch-processing enrollment system for fleet vehicles across different brands (Maruti, Ford, Toyota, etc.).

## Overview

The system handles multi-step enrollment workflows using a **DAG (Direct Acyclic Graph)** architecture. Each brand has its own DAG of steps (validate_vin → get_products → submit_enrollment → etc.).

### Key Features

- **JSON-driven Configuration**: Each brand's workflow is defined in a config file
- **Step Strategy Pattern**: Different execution strategies for sync vs async steps
- **Rate Limiting**: Per-step rate limiting with configurable batch sizes
- **Async Webhook Handling**: Wait for callbacks before proceeding to next step
- **Aggregation Rules**: Configurable rules for when to proceed (count, all_products, percentage)
- **Fault Tolerance**: Callback timeouts and retry logic

## How It Works

### Step Types

| Type | Strategy | Behavior |
|------|----------|----------|
| `sync` | `SyncAPIStrategy` | Call API, push to next step on success |
| `async` | `AsyncInitiatorStrategy` | Initiate async process, wait for webhook callbacks |

### Sync Steps

```
Queue Worker → SyncAPIStrategy → Call Brand API → On Success → Push to Next Step
```

### Async Steps

```
Queue Worker → AsyncInitiatorStrategy → Initiate Process → Update DB (awaiting_callback)
                                                        → Start Timeout Timer
                                                        → DO NOT push to next step

[Webhook Router waits for callbacks...]

Webhook Callback → Correlate by requestId → Evaluate Aggregation Rule
                                                     ↓
                        If satisfied: → Update state → Push to Next Step
```

### Aggregation Rules

| Rule | Description |
|------|-------------|
| `count` | Wait for N successful callbacks |
| `all_products` | Wait for all expected product IDs |
| `percentage` | Wait for X% success rate |
| `any` | Proceed on first successful callback |

## Project Structure

```
src/
├── config/
│   ├── maruti-dag-config.ts      # Maruti workflow definition
│   └── maruti-webhook-config.ts  # Maruti callback aggregation rules
├── dag/
│   ├── dag-engine.ts             # Topological sort, dependency resolution
│   ├── step-strategy.ts          # Strategy interface & registry
│   ├── webhook-router.ts         # Central webhook handler
│   └── strategies/
│       ├── sync-api.strategy.ts         # Sync step execution
│       ├── async-initiator.strategy.ts  # Async step initiation
│       └── webhook-receiver.strategy.ts # Aggregation rule config
├── demo/
│   ├── demo.ts                   # Demo script
│   └── mock-maruti-client.ts     # Mock client for testing
└── types/
    └── index.ts                  # Core interfaces
```

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 18+

### Run the Demo

```bash
./start-demo.sh
```

This script:
1. Starts PostgreSQL and Redis containers
2. Runs database migrations
3. Executes the demo showing full enrollment flow

### Demo Output

The demo creates sample enrollments and walks through:

1. **validate_vin** (sync) - Validates VIN format
2. **get_products** (sync) - Fetches available products
3. **submit_enrollment** (async) - Initiates async process
4. **Simulated Webhooks** - Receives callbacks for 3 products
5. **create_record** - Proceeds after all products enrolled

```
DAG STRUCTURE
  1. validate_vin [SYNC] (entry point)
  2. get_products [SYNC] depends on: validate_vin
  3. submit_enrollment [ASYNC] depends on: get_products
  4. create_record [SYNC] depends on: submit_enrollment
  5. activate_services [SYNC] depends on: create_record
  6. finalize_enrollment [SYNC] depends on: activate_services
```

## Adding a New Brand

1. **Create DAG config**: `src/config/ford-dag-config.ts`

```typescript
export const FORD_CONFIG: BrandConfig = {
  brand: 'ford',
  api: {
    baseUrl: process.env.FORD_API_URL,
    auth: { type: 'api_key', header: 'X-Ford-API-Key', key: process.env.FORD_API_KEY },
    timeout: '30s',
  },
  steps: [
    { id: 'validate_vin', type: 'sync', dependencies: [], rateLimit: { requestsPerSecond: 5 }, ... },
    { id: 'submit_enrollment', type: 'async', dependencies: ['validate_vin'], ... },
  ],
  callback: { timeout: '24h' },
};
```

2. **Create webhook config** (if async steps exist): `src/config/ford-webhook-config.ts`

```typescript
export const FORD_WEBHOOK_CONFIG = [
  {
    stepId: 'submit_enrollment',
    aggregation: { type: 'count', count: 2, successCodes: ['6700'] },
    nextStep: 'activate_services',
  },
];
```

3. **Register in factory**: Add to `BrandClientFactory` in `src/dag/maruti-client.ts`

## Environment Variables

```bash
DATABASE_URL=postgresql://motorq:motorq123@localhost:5432/motorq
REDIS_HOST=localhost
REDIS_PORT=6379
MARUTI_API_URL=https://api.maruti-suzuki.com
MARUTI_API_KEY=your_api_key
MARUTI_WEBHOOK_SECRET=your_webhook_secret
```

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                         API Layer                           │
│  POST /enrollments    GET /enrollments/:vin    POST /webhooks│
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    PostgreSQL (Prisma)                      │
│         Enrollment + EnrollmentCallback tables              │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     BullMQ (Redis)                          │
│              Queue: {brand}:{stepId}                        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Brand Client (GenericBrandClient)              │
│  DAG Engine │ Rate Limiter │ Batch Executor │ Timeout       │
└─────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
    [SyncAPIStrategy]              [AsyncInitiatorStrategy]
    - Call API                     - Initiate async
    - Push to next                 - Wait for webhook
                                      │
                                      ▼
                              [WebhookRouter]
                              - Correlate requestId
                              - Evaluate aggregation
                              - Push when satisfied
```

## License

MIT