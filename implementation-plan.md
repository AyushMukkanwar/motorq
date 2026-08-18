# Fleet Car Enrollment System - Implementation Plan

## Overview

A fault-tolerant, batch-processing enrollment system that handles multi-step enrollment workflows for fleet vehicles across different brands. Each brand has its own DAG (Direct Acyclic Graph) of enrollment steps.

**Key Design:** Factory pattern where brand clients are created from configuration. All execution logic (DAG, rate limiting, batching, timeout) is contained within the brand client.

---

## Architecture

### High-Level Components

```
┌─────────────────────────────────────────────────────────────────┐
│                         API Layer (NestJS)                      │
│  - POST /enrollments       (enroll vehicles)                    │
│  - GET  /enrollments/:vin  (get status)                         │
│  - POST /webhooks/maruti   (receive callbacks)                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    PostgreSQL (Prisma ORM)                      │
│  - Enrollment          (per-VIN state and progress)            │
│  - EnrollmentCallback  (async acknowledgement tracking)         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     BullMQ (Redis-backed Queue)                 │
│  - Single queue, job names as `brand:stepId`                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│              Brand Client (GenericBrandClient)                  │
│  - DAG Engine         (topological sort, dependency resolution)│
│  - Rate Limiter       (token bucket per step)                   │
│  - Batch Executor     (respects per-step batch size)            │
│  - Callback Timeout   (max wait time for async steps)           │
└─────────────────────────────────────────────────────────────────┘
```

---

## Factory Pattern

### Brand Configuration

```typescript
interface BrandConfig {
  brand: string;
  api: {
    baseUrl: string;
    auth: { type: 'api_key' | 'bearer'; header: string; key: string };
    timeout: string;
  };
  steps: StepConfig[];
  callback?: { timeout: string; maxRetries?: number };
}

interface StepConfig {
  id: string;
  name: string;
  type: 'sync' | 'async';
  dependencies: string[];       // Steps that must complete before this one
  rateLimit: { requestsPerSecond: number; batchSize?: number };
  endpoint: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
}
```

### Factory

```typescript
class BrandClientFactory {
  create(config: BrandConfig): GenericBrandClient {
    switch (config.brand) {
      case 'maruti': return new MarutiClient(config);
      // Easy to add: case 'ford': return new FordClient(config);
      default: return new GenericBrandClient(config);
    }
  }
}
```

### Usage

```typescript
// In app.module.ts
const factory = new BrandClientFactory();
const marutiClient = factory.create(MARUTI_CONFIG);
```

---

## GenericBrandClient (All Logic in Client)

The client handles everything:

```typescript
class GenericBrandClient implements BrandClient {
  // DAG operations
  getAllSteps(): StepConfig[]
  getEntrySteps(): StepConfig[]
  getNextSteps(completedSteps: string[]): StepConfig[]

  // Execution (includes rate limiting + batching)
  async executeStep(stepId, enrollments): Promise<StepExecutionResult>

  // Callback handling
  parseCallback(payload): CallbackPayload | null
  interpretCallbackError(errorCode): CallbackInterpretation
  startCallbackTimeout(enrollmentId, onTimeout): void  // For async steps
  cancelCallbackTimeout(enrollmentId): void
}
```

### Rate Limiting

```typescript
// Each step has its own rate limit
{
  id: 'validate_vin',
  rateLimit: { requestsPerSecond: 5, batchSize: 50 }
},
{
  id: 'get_products',
  rateLimit: { requestsPerSecond: 10, batchSize: 1 }
}
```

### Callback Timeout

When entering async step (e.g., `submit_enrollment`):

```typescript
brandClient.startCallbackTimeout(enrollmentId, () => {
  // Called after timeout (e.g., 24h)
  // Mark enrollment as failed
  await markAsFailed(enrollmentId, 'Callback timeout');
});
```

If callback arrives before timeout, cancel the timer:

```typescript
brandClient.cancelCallbackTimeout(enrollmentId);
```

---

## Maruti Configuration Example

```typescript
const MARUTI_CONFIG: BrandConfig = {
  brand: 'maruti',
  api: {
    baseUrl: process.env.MARUTI_API_URL,
    auth: { type: 'api_key', header: 'X-Maruti-API-Key', key: process.env.MARUTI_API_KEY },
    timeout: '30s',
  },
  steps: [
    { id: 'validate_vin', dependencies: [], rateLimit: { requestsPerSecond: 5, batchSize: 50 }, ... },
    { id: 'get_products', dependencies: ['validate_vin'], rateLimit: { requestsPerSecond: 10, batchSize: 1 }, ... },
    { id: 'submit_enrollment', dependencies: ['get_products'], rateLimit: { requestsPerSecond: 10, batchSize: 1 }, type: 'async', ... },
  ],
  callback: { timeout: '24h' },
};
```

---

## DAG Example

```
validate_vin ──→ get_products ──→ submit_enrollment (async)
                                    │
                                    ↓ (callback)
                              awaiting_callback ──→ completed
```

Steps declare dependencies, not next steps. DAG engine resolves execution order.

---

## Current File Structure

```
src/
├── main.ts
├── app.module.ts                 # Creates brand clients via factory
├── dag/
│   ├── dag-engine.ts             # Topological sort, getReadySteps
│   ├── rate-limiter.ts           # Token bucket implementation
│   ├── brand-client.ts           # GenericBrandClient with all logic
│   ├── step-strategy.ts          # StepStrategy interface & registry
│   ├── webhook-router.ts         # Global webhook router
│   ├── strategies/
│   │   ├── index.ts
│   │   ├── sync-api.strategy.ts  # SyncAPIStrategy
│   │   ├── async-initiator.strategy.ts  # AsyncInitiatorStrategy
│   │   └── webhook-receiver.strategy.ts  # WebhookReceiverStrategy
│   └── index.ts
├── types/
│   └── index.ts                  # BrandClient, StepConfig, BrandConfig
├── services/
│   ├── enrollment.service.ts     # Enrollment CRUD
│   └── batch-processor.service.ts
├── queue/
│   ├── queue.module.ts
│   ├── enrollment.producer.ts    # Job enqueueing
│   └── enrollment.processor.ts   # Job processing
├── controllers/
│   ├── enrollment.controller.ts
│   └── webhook.controller.ts
└── config/
    ├── maruti.config.ts          # Maruti configuration
    ├── maruti-dag-config.ts      # Maruti DAG with all steps
    └── maruti-webhook-config.ts  # Maruti webhook aggregation rules
```

---

## Implementation Status

### Phase 1: Core Infrastructure ✅

### Phase 2: Brand Client Abstraction ✅

- [x] `BrandClient` interface
- [x] `GenericBrandClient` with all logic (DAG, rate limiting, batching, timeout)
- [x] `BrandClientFactory`
- [x] `MarutiClient` extending generic client

### Phase 3: Batch Processing ✅

- [x] Rate limiter (token bucket per step)
- [x] Batch executor respects per-step batch size

### Phase 4: Queue Integration ✅

### Phase 5: API Endpoints ✅

### Phase 6: Fault Tolerance (Callback Timeout) ✅

- [x] `startCallbackTimeout` - starts timer when entering async step
- [x] `cancelCallbackTimeout` - cancels timer when callback arrives

### Phase 7: Step Strategy Pattern ✅

- [x] `StepStrategy` abstract base class with interface
- [x] `SyncAPIStrategy` - sync execution, pushes to next queue on success
- [x] `AsyncInitiatorStrategy` - initiates async process, waits for callback
- [x] `WebhookReceiverStrategy` - defines aggregation rules for webhook router
- [x] `StepStrategyRegistry` - lookup strategies by step type

### Phase 8: Global Webhook Router ✅

- [x] Central webhook endpoint per brand
- [x] RequestId correlation to enrollment
- [x] Aggregation rule evaluation (count, all_products, percentage, any)
- [x] DAG resume on rule satisfaction

### Phase 9: Testing (Pending)

---

## Step Strategy Pattern

The system uses a **Strategy Pattern** for step execution, allowing different execution behaviors based on step type.

### StepStrategy Interface

```typescript
interface StepExecutionContext {
  stepId: string;
  stepConfig: StepConfig;
  enrollments: EnrollmentContext[];
  brand: string;
}

abstract class StepStrategy {
  abstract readonly type: 'sync' | 'async' | 'webhook';
  abstract execute(context: StepExecutionContext): Promise<StepStrategyResult>;
}
```

### Available Strategies

| Strategy | Type | Behavior |
|----------|------|----------|
| `SyncAPIStrategy` | `sync` | Calls API, pushes to next queue on success |
| `AsyncInitiatorStrategy` | `async` | Initiates async process, updates DB to `awaiting_callback`, does NOT push to next queue (waits for webhook) |
| `WebhookReceiverStrategy` | `webhook` | Passive configuration for webhook router's aggregation rules |

### Strategy Execution Flow

```
Queue Worker → Get Step Config → Lookup Strategy by type → Execute Strategy
                                                          ↓
                                    ┌─────────────────────────────────────┐
                                    │ SyncAPIStrategy                      │
                                    │ - Call API with rate limiting        │
                                    │ - Push to next step's queue on ok   │
                                    └─────────────────────────────────────┘
                                    ┌─────────────────────────────────────┐
                                    │ AsyncInitiatorStrategy               │
                                    │ - Call initiation API               │
                                    │ - Store requestId + update state    │
                                    │ - Start callback timeout            │
                                    │ - DO NOT push to next queue         │
                                    └─────────────────────────────────────┘
```

## Global Webhook Router

Central endpoint (`/api/webhooks/{brand}`) that handles all async callbacks:

### Flow

```
1. Receive callback (requestId, productId, vin, status, errorCode)
       ↓
2. Correlate to enrollment via requestId
       ↓
3. Store callback record in DB
       ↓
4. Interpret error code (retry/complete/ignore/fail)
       ↓
5. Evaluate aggregation rule for this step
   - Count-based: wait for N successful callbacks
   - All-products: wait for all expected products
   - Percentage: wait for X% success rate
   - Any: proceed on first success
       ↓
6. If rule satisfied:
   - Update enrollment state to next step
   - Push VIN to next step's queue
   ```

### Webhook Configuration

Each async step has a corresponding webhook config:

```typescript
{
  stepId: 'submit_enrollment',
  aggregation: {
    type: 'all_products',
    expectedProducts: ['product_1', 'product_2', 'product_3'],
    successCodes: ['6700'],
    failureCodes: ['6000', '6101', '6200'],
  },
  nextStep: 'create_record',
}
```

## Adding a New Brand

1. Create DAG configuration file:

```typescript
// src/config/ford-dag-config.ts
export const FORD_CONFIG: BrandConfig = {
  brand: 'ford',
  api: { ... },
  steps: [
    { id: 'validate_ownership', type: 'sync', dependencies: [], rateLimit: { requestsPerSecond: 5 }, ... },
    { id: 'check_eligibility', type: 'sync', dependencies: ['validate_ownership'], ... },
    { id: 'submit_enrollment', type: 'async', dependencies: ['check_eligibility'], ... },
    // ...
  ],
  callback: { timeout: '12h' },
};
```

2. Create webhook configuration file (if async steps exist):

```typescript
// src/config/ford-webhook-config.ts
export const FORD_WEBHOOK_CONFIG: FordWebhookStepConfig[] = [
  {
    stepId: 'submit_enrollment',
    aggregation: { type: 'count', count: 2, successCodes: ['6700'] },
    nextStep: 'activate_services',
  },
];
```

3. Add to factory:

```typescript
// src/dag/maruti-client.ts
case 'ford': return new GenericBrandClient(config);  // Or custom FordClient
```

4. Register in app.module and create WebhookRouter:

```typescript
// src/app.module.ts
const fordClient = factory.create(FORD_CONFIG);
const fordWebhookRouter = webhookRouterFactory.createRouter(
  'ford',
  fordClient,
  FORD_WEBHOOK_CONFIG.map(toWebhookRouterConfig)
);
```

---

## Running the Demo

```bash
# Start PostgreSQL and Redis
docker-compose up -d

# Run the demo
npx tsx src/demo/demo.ts
```

The demo shows:
- DAG execution with step strategy pattern
- SyncAPIStrategy for validate_vin and get_products
- AsyncInitiatorStrategy for submit_enrollment (with webhook callback simulation)
- WebhookRouter aggregation evaluation

---

## Environment Variables

```bash
DATABASE_URL=postgresql://user:pass@localhost:5432/enrollment_db
REDIS_HOST=localhost
REDIS_PORT=6379
MARUTI_API_URL=https://api.maruti-suzuki.com
MARUTI_API_KEY=your_api_key
MARUTI_WEBHOOK_SECRET=your_webhook_secret
```

---

## Deferred

- Unit tests
- Manual intervention APIs
- Enhanced monitoring