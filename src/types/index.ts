import { EnrollmentState } from '@prisma/client';

// ============================================
// Configuration Types (for factory pattern)
// ============================================

export interface RateLimitConfig {
  requestsPerSecond: number;
  batchSize?: number;
}

export interface StepConfig {
  id: string;
  name: string;
  type: 'sync' | 'async';
  /** Steps that must complete before this one */
  dependencies: string[];
  rateLimit: RateLimitConfig;
  endpoint: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  timeout?: string;
  retryable?: boolean;
}

export interface BrandConfig {
  brand: string;
  api: {
    baseUrl: string;
    auth: {
      type: 'api_key' | 'bearer';
      header: string;
      key: string;
    };
    timeout: string;
  };
  steps: StepConfig[];
  callback?: {
    timeout: string;  // Max wait time for callback
    maxRetries?: number;
  };
}

// ============================================
// Client Interface
// ============================================

export interface EnrollmentContext {
  enrollmentId: string;
  vin: string;
  stepData: Record<string, unknown>;
  enrolledProducts: string[];
  requestId: string;
}

export interface StepResult {
  success: boolean;
  data?: unknown;
  error?: string;
  errorCode?: string;
}

export interface StepExecutionResult {
  success: boolean;
  results: Map<string, StepResult>;
  failedCount: number;
  successCount: number;
}

export interface CallbackPayload {
  requestId: string;
  productId: string;
  vin: string;
  status: string;
  errorCode?: string;
}

export interface CallbackInterpretation {
  action: 'retry' | 'complete' | 'ignore' | 'fail';
  message: string;
}

/**
 * Brand client interface
 * All execution logic is contained in the client
 */
export interface BrandClient {
  readonly brand: string;
  readonly config: BrandConfig;

  // DAG operations
  getAllSteps(): StepConfig[];
  getEntrySteps(): StepConfig[];
  getNextSteps(completedSteps: string[]): StepConfig[];
  getStepConfig(stepId: string): StepConfig | undefined;
  stepToState(stepId: string): EnrollmentState;

  // Execution
  executeStep(stepId: string, enrollments: EnrollmentContext[]): Promise<StepExecutionResult>;

  // Callbacks
  parseCallback(payload: unknown): CallbackPayload | null;
  interpretCallbackError(errorCode: string): CallbackInterpretation;

  // Callback timeout management
  startCallbackTimeout(enrollmentId: string, onTimeout: () => void): void;
  cancelCallbackTimeout(enrollmentId: string): void;

  // Configuration
  getCallbackTimeout(): number;  // Returns timeout in ms
}

// ============================================
// Factory
// ============================================

export interface BrandClientFactory {
  create(config: BrandConfig): BrandClient;
}