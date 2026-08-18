import { MARUTI_CONFIG } from '../config/maruti-dag-config';
import { EnrollmentContext, StepResult } from '../types';
import { MarutiClient } from '../dag/maruti-client';
import { SyncAPIStrategy, AsyncInitiatorStrategy } from '../dag/strategies';
import { PrismaClient } from '@prisma/client';

/**
 * Mock Maruti client for demo purposes
 * Extends MarutiClient with mock API implementations and strategy support
 */
export class MockMarutiClient extends MarutiClient {
  private mockDelay = 100; // ms delay to simulate API call
  private prisma: PrismaClient | null = null;

  constructor(prisma?: PrismaClient) {
    super(MARUTI_CONFIG);
    this.prisma = prisma || null;
  }

  /**
   * Get strategy for a step based on its type
   */
  getStrategyForStep(stepId: string): SyncAPIStrategy | AsyncInitiatorStrategy | null {
    const stepConfig = this.getStepConfig(stepId);
    if (!stepConfig) return null;

    if (stepConfig.type === 'sync') {
      return new SyncAPIStrategy(this, this.prisma || undefined);
    } else if (stepConfig.type === 'async') {
      return new AsyncInitiatorStrategy(this, this.prisma || undefined);
    }
    return null;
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
    console.log(`Type: ${step.type.toUpperCase()}`);

    // Use strategy pattern to determine behavior
    const strategy = this.getStrategyForStep(stepId);
    if (step.type === 'async' && strategy instanceof AsyncInitiatorStrategy) {
      console.log(`→ Will wait for webhook callbacks before proceeding`);
    } else if (step.type === 'sync' && strategy instanceof SyncAPIStrategy) {
      console.log(`→ Will push to next step queue on success`);
    }
    console.log('---');

    const results = new Map<string, StepResult>();

    // Process in batches with rate limiting
    const batchSize = step.rateLimit.batchSize || 1;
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
            products: ['product_1', 'product_2', 'product_3'],
          },
        };

      case 'submit_enrollment':
        // Mock: returns request ID for async callback
        await this.sleep(this.mockDelay);
        const requestId = `REQ_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        console.log(`    ✓ Submitted for async processing`);
        console.log(`    → Request ID: ${requestId}`);
        console.log(`    → Will wait for ${3} product callbacks (errorCode 6700)`);
        console.log(`    → Then proceed to: create_record`);
        return {
          success: true,
          data: { requestId, status: 'pending' },
        };

      case 'create_record':
        // Mock: creates vehicle record
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Vehicle record created`);
        return { success: true };

      case 'activate_services':
        // Mock: activates services
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Fleet services activated`);
        return { success: true };

      case 'finalize_enrollment':
        // Mock: finalizes enrollment
        await this.sleep(this.mockDelay);
        console.log(`    ✓ Enrollment finalized`);
        return { success: true };

      default:
        return { success: false, error: `Unknown step: ${stepId}` };
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Simulate receiving a webhook callback (for async steps)
   */
  simulateWebhookCallback(enrollmentId: string, requestId: string, productId: string, errorCode: string = '6700'): void {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`WEBHOOK CALLBACK RECEIVED`);
    console.log(`${'='.repeat(60)}`);
    console.log(`  enrollmentId: ${enrollmentId.slice(0, 8)}...`);
    console.log(`  requestId:    ${requestId}`);
    console.log(`  productId:    ${productId}`);
    console.log(`  errorCode:    ${errorCode} (${errorCode === '6700' ? 'SUCCESS' : 'FAILURE'})`);
    console.log('---');

    // Cancel the timeout timer
    this.cancelCallbackTimeout(enrollmentId);

    console.log(`✓ Callback processed`);
    console.log(`  → Stored callback record in DB`);
    console.log(`  → Evaluating aggregation rule...`);
    console.log(`  → If all ${3} products received, will push to create_record\n`);
  }

  /**
   * Show webhook routing configuration for this brand
   */
  showWebhookConfig(): void {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`WEBHOOK ROUTER CONFIGURATION FOR MARUTI`);
    console.log(`${'='.repeat(60)}`);
    console.log(`\nAsync steps and their aggregation rules:\n`);

    const asyncSteps = this.getAllSteps().filter(s => s.type === 'async');
    for (const step of asyncSteps) {
      console.log(`  Step: ${step.id}`);
      console.log(`    Aggregation: wait for all 3 products`);
      console.log(`    Success codes: 6700`);
      console.log(`    Failure codes: 6000, 6101, 6200`);
      console.log(`    On satisfaction: push to create_record\n`);
    }
  }
}