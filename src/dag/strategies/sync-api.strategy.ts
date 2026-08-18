import { Injectable, Logger } from '@nestjs/common';
import { BrandClient } from '../../types';
import {
  StepStrategy,
  StepExecutionContext,
  StepStrategyResult,
} from '../step-strategy';

/**
 * Synchronous API Strategy
 *
 * Takes a batch from the input queue, calls the brand API, and upon success,
 * pushes the batch to the next step's queue.
 *
 * Use for: validate_vin, get_products (any step where the API responds immediately)
 */
@Injectable()
export class SyncAPIStrategy extends StepStrategy {
  readonly type: 'sync' = 'sync';
  private readonly logger = new Logger(SyncAPIStrategy.name);

  constructor(private brandClient: BrandClient) {
    super();
  }

  async execute(context: StepExecutionContext): Promise<StepStrategyResult> {
    const { stepId, enrollments } = context;

    this.logger.log(
      `SyncAPIStrategy executing step ${stepId} for ${enrollments.length} enrollments`,
    );

    try {
      // Execute step via brand client (includes rate limiting + batching)
      const result = await this.brandClient.executeStep(stepId, enrollments);

      // Count successful enrollments
      let successCount = 0;
      const proceedEnrollmentIds: string[] = [];

      result.results.forEach((stepResult, enrollmentId) => {
        if (stepResult.success) {
          successCount++;
          proceedEnrollmentIds.push(enrollmentId);
        }
      });

      this.logger.log(
        `Step ${stepId} completed: ${successCount}/${enrollments.length} successful`,
      );

      return {
        success: result.success,
        processedCount: enrollments.length,
        results: result,
        // Always push to next queue for sync steps (brand client handles errors per enrollment)
        pushToNext: true,
        proceedEnrollmentIds,
      };
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Step ${stepId} failed: ${err.message}`);

      return {
        success: false,
        processedCount: 0,
        results: {
          success: false,
          results: new Map(),
          failedCount: enrollments.length,
          successCount: 0,
        },
        pushToNext: false,
      };
    }
  }
}