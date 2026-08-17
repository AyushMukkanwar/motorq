import axios, { AxiosInstance } from 'axios';
import { EnrollmentState } from '@prisma/client';
import {
  BrandClient,
  BrandConfig,
  StepConfig,
  EnrollmentContext,
  StepExecutionResult,
  StepResult,
  CallbackPayload,
  CallbackInterpretation,
} from '../types';
import { DAGEngine } from './dag-engine';
import { RateLimiter } from './rate-limiter';

/**
 * Generic brand client created from configuration
 * Handles DAG execution, rate limiting, batching, and callback timeouts
 */
export class GenericBrandClient implements BrandClient {
  readonly brand: string;
  readonly config: BrandConfig;

  private client: AxiosInstance;
  private dagEngine: DAGEngine;
  private rateLimiter: RateLimiter;
  private callbackTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(config: BrandConfig) {
    this.brand = config.brand;
    this.config = config;

    this.client = axios.create({
      baseURL: config.api.baseUrl,
      timeout: this.parseTimeout(config.api.timeout),
      headers: {
        [config.api.auth.header]: config.api.auth.key,
        'Content-Type': 'application/json',
      },
    });

    this.dagEngine = new DAGEngine();
    this.rateLimiter = new RateLimiter();

    // Validate DAG on creation
    const validation = this.dagEngine.validateDAG(config.steps);
    if (!validation.valid) {
      throw new Error(`Invalid DAG for ${config.brand}: ${validation.errors.join(', ')}`);
    }
  }

  // ============================================
  // DAG Operations
  // ============================================

  getAllSteps(): StepConfig[] {
    return this.config.steps;
  }

  getEntrySteps(): StepConfig[] {
    return this.dagEngine.getEntrySteps(this.config.steps);
  }

  getNextSteps(completedSteps: string[]): StepConfig[] {
    return this.dagEngine.getReadySteps(this.config.steps, completedSteps);
  }

  getStepConfig(stepId: string): StepConfig | undefined {
    return this.config.steps.find((s) => s.id === stepId);
  }

  stepToState(stepId: string): EnrollmentState {
    // Map step ID to enrollment state
    return stepId as EnrollmentState;
  }

  getExecutionOrder(): StepConfig[] {
    return this.dagEngine.getExecutionOrder(this.config.steps);
  }

  // ============================================
  // Execution
  // ============================================

  /**
   * Execute a step with rate limiting and batching
   */
  async executeStep(
    stepId: string,
    enrollments: EnrollmentContext[],
  ): Promise<StepExecutionResult> {
    const stepConfig = this.getStepConfig(stepId);
    if (!stepConfig) {
      return {
        success: false,
        results: new Map(),
        failedCount: enrollments.length,
        successCount: 0,
      };
    }

    const { requestsPerSecond, batchSize = 1 } = stepConfig.rateLimit;
    const results = new Map<string, StepResult>();
    let successCount = 0;
    let failedCount = 0;

    // Process in batches
    for (let i = 0; i < enrollments.length; i += batchSize) {
      const batch = enrollments.slice(i, i + batchSize);

      // Wait for rate limit
      await this.rateLimiter.acquire(`${this.brand}:${stepId}`, stepConfig.rateLimit);

      // Execute batch
      const batchResult = await this.executeBatch(stepId, batch, stepConfig);

      // Collect results
      for (const [id, result] of batchResult) {
        results.set(id, result);
        if (result.success) {
          successCount++;
        } else {
          failedCount++;
        }
      }
    }

    return {
      success: failedCount === 0,
      results,
      failedCount,
      successCount,
    };
  }

  /**
   * Execute a batch of enrollments for a step
   * Override this method to implement brand-specific API calls
   */
  protected async executeBatch(
    stepId: string,
    enrollments: EnrollmentContext[],
    stepConfig: StepConfig,
  ): Promise<Map<string, StepResult>> {
    const results = new Map<string, StepResult>();

    switch (stepConfig.method) {
      case 'POST':
        for (const enrollment of enrollments) {
          try {
            const response = await this.client.post(stepConfig.endpoint, {
              ...this.buildRequestBody(stepId, enrollment),
            });
            results.set(enrollment.enrollmentId, { success: true, data: response.data });
          } catch (error) {
            results.set(enrollment.enrollmentId, {
              success: false,
              error: this.getErrorMessage(error),
              errorCode: this.getErrorCode(error),
            });
          }
        }
        break;

      case 'GET':
        for (const enrollment of enrollments) {
          try {
            const response = await this.client.get(stepConfig.endpoint, {
              params: this.buildQueryParams(stepId, enrollment),
            });
            results.set(enrollment.enrollmentId, { success: true, data: response.data });
          } catch (error) {
            results.set(enrollment.enrollmentId, {
              success: false,
              error: this.getErrorMessage(error),
              errorCode: this.getErrorCode(error),
            });
          }
        }
        break;

      default:
        for (const enrollment of enrollments) {
          results.set(enrollment.enrollmentId, {
            success: false,
            error: `Unsupported method: ${stepConfig.method}`,
          });
        }
    }

    return results;
  }

  /**
   * Build request body for a step (override for custom logic)
   */
  protected buildRequestBody(stepId: string, enrollment: EnrollmentContext): Record<string, unknown> {
    return {
      vims: [enrollment.vin],
    };
  }

  /**
   * Build query params for a step (override for custom logic)
   */
  protected buildQueryParams(stepId: string, enrollment: EnrollmentContext): Record<string, unknown> {
    return {
      vin: enrollment.vin,
    };
  }

  // ============================================
  // Callback Handling
  // ============================================

  /**
   * Parse callback payload
   */
  parseCallback(payload: unknown): CallbackPayload | null {
    const data = payload as Record<string, unknown>;
    if (!data.requestId || !data.productId || !data.vin) {
      return null;
    }
    return {
      requestId: String(data.requestId),
      productId: String(data.productId),
      vin: String(data.vin),
      status: String(data.status || 'unknown'),
      errorCode: data.errorCode ? String(data.errorCode) : undefined,
    };
  }

  /**
   * Interpret callback error code
   */
  interpretCallbackError(errorCode: string): CallbackInterpretation {
    // Default implementation - override for brand-specific codes
    switch (errorCode) {
      case '6100':
        return { action: 'retry', message: 'Still processing' };
      case '6700':
        return { action: 'complete', message: 'Successfully enrolled' };
      case '6800':
        return { action: 'ignore', message: 'Duplicate request' };
      default:
        return { action: 'fail', message: `Unknown error: ${errorCode}` };
    }
  }

  /**
   * Get callback timeout in milliseconds
   */
  getCallbackTimeout(): number {
    const timeout = this.config.callback?.timeout || '24h';
    return this.parseTimeout(timeout);
  }

  /**
   * Start callback timeout timer for an enrollment
   */
  startCallbackTimeout(enrollmentId: string, callback: () => void): void {
    const timeoutMs = this.getCallbackTimeout();
    const timer = setTimeout(() => {
      this.callbackTimers.delete(enrollmentId);
      callback();
    }, timeoutMs);

    this.callbackTimers.set(enrollmentId, timer);
  }

  /**
   * Cancel callback timeout timer
   */
  cancelCallbackTimeout(enrollmentId: string): void {
    const timer = this.callbackTimers.get(enrollmentId);
    if (timer) {
      clearTimeout(timer);
      this.callbackTimers.delete(enrollmentId);
    }
  }

  // ============================================
  // Helpers
  // ============================================

  private parseTimeout(timeout: string): number {
    const match = timeout.match(/^(\d+)(ms|s|m|h)$/);
    if (!match) return 30000; // Default 30s

    const value = parseInt(match[1]);
    const unit = match[2];

    switch (unit) {
      case 'ms': return value;
      case 's': return value * 1000;
      case 'm': return value * 60 * 1000;
      case 'h': return value * 60 * 60 * 1000;
      default: return 30000;
    }
  }

  private getErrorMessage(error: unknown): string {
    return (error as { message?: string })?.message || 'Unknown error';
  }

  private getErrorCode(error: unknown): string | undefined {
    return (error as { response?: { status?: number } })?.response?.status?.toString();
  }
}