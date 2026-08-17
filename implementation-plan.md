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
│   ├── maruti-client.ts          # Maruti-specific overrides + factory
│   ├── maruti.config.ts          # Maruti configuration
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
    └── config.module.ts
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

### Phase 7: Testing (Pending)

---

## Adding a New Brand

1. Create configuration file:

```typescript
// src/dag/ford.config.ts
export const FORD_CONFIG: BrandConfig = {
  brand: 'ford',
  api: { ... },
  steps: [
    { id: 'validate_ownership', dependencies: [], rateLimit: { requestsPerSecond: 5 }, ... },
    { id: 'check_eligibility', dependencies: ['validate_ownership'], ... },
    // ...
  ],
  callback: { timeout: '12h' },
};
```

2. Add to factory:

```typescript
// src/dag/maruti-client.ts
case 'ford': return new GenericBrandClient(config);  // Or custom FordClient
```

3. Register in app.module:

```typescript
{
  provide: 'BRAND_CLIENTS',
  useFactory: (factory: BrandClientFactory) => {
    return new Map([
      [factory.create(MARUTI_CONFIG).brand, factory.create(MARUTI_CONFIG)],
      [factory.create(FORD_CONFIG).brand, factory.create(FORD_CONFIG)],
    ]);
  },
  inject: [BrandClientFactory],
}
```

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