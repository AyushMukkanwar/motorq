import { MARUTI_CONFIG } from '../dag/maruti.config';
import { EnrollmentContext, StepResult } from '../types';
import { MarutiClient } from '../dag/maruti-client';

/**
 * Mock Maruti client for demo purposes
 * Extends MarutiClient (from factory) with mock API implementations
 */
export class MockMarutiClient extends MarutiClient {
  private mockDelay = 100; // ms delay to simulate API call

  constructor() {
    // Pass the config to parent MarutiClient (factory will do this in production)
    super(MARUTI_CONFIG);
  }

  async executeStep(
    stepId: string,
    contexts: EnrollmentContext[],
  ): Promise<{ success: boolean; results: Map<string, StepResult>; failedCount: number; successCount: number }> {
    const step = this.getStepConfig(stepId);
    if (!step) {
      return {
        success: false,
        results: new Map(),
        failedCount: contexts.length,
        successCount: 0,
      };
    }

    console.log(`\n${'='.repeat(60)}`);
    console.log(`STEP: ${stepId.toUpperCase()}`);
    console.log(`${'='.repeat(60)}`);
    console.log(`Processing ${contexts.length} enrollments`);
    console.log(`Rate limit: ${step.rateLimit.requestsPerSecond} req/s, batch size: ${step.rateLimit.batchSize}`);
    if (step.type === 'async') {
      console.log(`Type: ASYNC (waiting for callback)`);
    } else if (step.type === 'sync') {
      console.log(`Type: SYNC`);
    }
    console.log('---');

    const results = new Map<string, StepResult>();

    // Process in batches
    const batchSize = step.rateLimit.batchSize;
    for (let i = 0; i < contexts.length; i += batchSize) {
      const batch = contexts.slice(i, i + batchSize);
      console.log(`\nBatch ${Math.floor(i / batchSize) + 1}: Processing ${batch.length} enrollments`);

      // Rate limit delay
      if (step.rateLimit.requestsPerSecond > 0) {
        const delay = 1000 / step.rateLimit.requestsPerSecond;
        console.log(`  Rate limit: sleeping ${delay.toFixed(0)}ms before API call`);
        await this.sleep(delay);
      }

      // Mock API call
      for (const ctx of batch) {
        const result = await this.mockApiCall(stepId, ctx);
        results.set(ctx.enrollmentId, result);
      }

      console.log(`  ✓ Batch complete`);
    }

    console.log(`\n${stepId} complete: ${results.size} enrollments processed`);

    const successCount = Array.from(results.values()).filter(r => r.success).length;
    const failedCount = results.size - successCount;

    return { success: failedCount === 0, results, failedCount, successCount };
  }

  private async mockApiCall(stepId: string, ctx: EnrollmentContext): Promise<StepResult> {
    console.log(`  → ${stepId}(enrollmentId=${ctx.enrollmentId.slice(0, 8)}..., vin=${ctx.vin})`);

    // Simulate different behaviors per step
    switch (stepId) {
      case 'validate_vin':
        // Mock: VIN is valid if 17 chars
        const isValid = ctx.vin.length === 17;
        await this.sleep(this.mockDelay);
        if (isValid) {
          console.log(`    ✓ VIN ${ctx.vin} is valid`);
          return { success: true, data: { valid: true } };
        } else {
          console.log(`    ✗ VIN ${ctx.vin} is invalid`);
          return { success: false, error: 'Invalid VIN format' };
        }

      case 'get_products':
        // Mock: returns supported products
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Fetching products for ${ctx.vin}`);
        return {
          success: true,
          data: {
            products: ['SOTA_NAV_E', 'SOTA_SAFE_E', 'SOTA_DRIVE_E'],
          },
        };

      case 'submit_enrollment':
        // Mock: returns request ID for async callback
        await this.sleep(this.mockDelay);
        const requestId = `REQ_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        console.log(`    ✓ Submitted for async processing, requestId=${requestId}`);
        return {
          success: true,
          data: { requestId, status: 'pending' },
        };

      case 'create_record':
        // Mock: creates vehicle record
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Vehicle record created`);
        return { success: true };

      case 'notify':
        // Mock: sends notification
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Notification sent`);
        return { success: true };

      default:
        return { success: false, error: `Unknown step: ${stepId}` };
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Simulate receiving a callback (for async steps)
   */
  simulateCallback(enrollmentId: string, requestId: string, success: boolean = true): void {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`CALLBACK RECEIVED`);
    console.log(`${'='.repeat(60)}`);
    console.log(`enrollmentId: ${enrollmentId.slice(0, 8)}...`);
    console.log(`requestId: ${requestId}`);
    console.log(`status: ${success ? 'SUCCESS' : 'FAILED'}`);
    console.log('---');
    console.log(`✓ Callback processed\n`);

    // Cancel the timeout timer
    this.cancelCallbackTimeout(enrollmentId);
  }
}