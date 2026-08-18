import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { BrandClient, StepResult } from '../../types';
import {
  StepStrategy,
  StepExecutionContext,
  StepStrategyResult,
} from '../step-strategy';

/**
 * Async Initiator Strategy
 *
 * Takes a batch from the input queue, calls the brand API to initiate an async process,
 * updates the DB state to WAITING_FOR_CALLBACK with a requestId, and STOPS
 * (does NOT push to the next queue).
 *
 * The webhook router will resume the DAG when all callbacks arrive.
 *
 * Use for: submit_enrollment, create_order (any step that requires async callback)
 */
@Injectable()
export class AsyncInitiatorStrategy extends StepStrategy {
  readonly type: 'async' = 'async';
  private readonly logger = new Logger(AsyncInitiatorStrategy.name);
  private prisma: PrismaClient;

  constructor(private brandClient: BrandClient, prisma?: PrismaClient) {
    super();
    this.prisma = prisma || new PrismaClient();
  }

  async execute(context: StepExecutionContext): Promise<StepStrategyResult> {
    const { stepId, enrollments, brand } = context;

    this.logger.log(
      `AsyncInitiatorStrategy executing step ${stepId} for ${enrollments.length} enrollments`,
    );

    // Generate a batch requestId for this step execution
    const batchRequestId = `${brand}-${stepId}-${uuidv4()}`;
    const results = new Map<string, StepResult>();

    for (const enrollment of enrollments) {
      try {
        // Call brand API to initiate async process
        const response = await this.callInitiationAPI(enrollment, stepId);

        // Extract requestId from response (brand-specific)
        const requestId = response.requestId || `${batchRequestId}-${enrollment.enrollmentId}`;

        // Update enrollment state to WAITING_FOR_CALLBACK
        await this.prisma.enrollment.update({
          where: { id: enrollment.enrollmentId },
          data: {
            state: EnrollmentState.awaiting_callback,
            stepData: {
              currentStep: stepId,
              batchRequestId,
              stepRequestId: requestId,
              initiatedAt: new Date().toISOString(),
            },
          },
        });

        // Create callback tracking record
        await this.prisma.enrollmentCallback.create({
          data: {
            enrollmentId: enrollment.enrollmentId,
            requestId: requestId,
            productId: response.productId || 'unknown',
            vin: enrollment.vin,
            status: 'initiated',
          },
        });

        // Start callback timeout
        this.brandClient.startCallbackTimeout(enrollment.enrollmentId, async () => {
          this.logger.warn(`Callback timeout for enrollment ${enrollment.enrollmentId}`);
          await this.handleCallbackTimeout(enrollment.enrollmentId);
        });

        results.set(enrollment.enrollmentId, { success: true });

        this.logger.log(
          `Enrollment ${enrollment.enrollmentId} initiated with requestId: ${requestId}`,
        );
      } catch (error) {
        const err = error as Error;
        this.logger.error(
          `Failed to initiate enrollment ${enrollment.enrollmentId}: ${err.message}`,
        );

        results.set(enrollment.enrollmentId, {
          success: false,
          error: err.message,
          errorCode: (err as { response?: { status?: number } })?.response?.status?.toString(),
        });
      }
    }

    const successCount = Array.from(results.values()).filter((r) => r.success).length;

    this.logger.log(
      `AsyncInitiator step ${stepId} initiated ${successCount}/${enrollments.length} enrollments`,
    );

    return {
      success: successCount === enrollments.length,
      processedCount: successCount,
      results: {
        success: successCount === enrollments.length,
        results,
        failedCount: enrollments.length - successCount,
        successCount,
      },
      // DO NOT push to next queue - wait for webhook callbacks
      pushToNext: false,
      proceedEnrollmentIds: [],
    };
  }

  /**
   * Call the brand API to initiate the async process
   * Override this method for brand-specific initiation logic
   */
  protected async callInitiationAPI(
    enrollment: { vin: string; enrollmentId: string; stepData: Record<string, unknown> },
    stepId: string,
  ): Promise<{ requestId?: string; productId?: string }> {
    // Default implementation - call the step's endpoint
    // Subclasses should override with brand-specific logic
    const stepConfig = this.brandClient.getStepConfig(stepId);
    if (!stepConfig) {
      throw new Error(`Step config not found: ${stepId}`);
    }

    // The brand client handles the actual API call
    const result = await this.brandClient.executeStep(stepId, [
      {
        enrollmentId: enrollment.enrollmentId,
        vin: enrollment.vin,
        stepData: enrollment.stepData,
        enrolledProducts: [],
        requestId: '',
      },
    ]);

    const stepResult = result.results.get(enrollment.enrollmentId);
    if (!stepResult?.success) {
      throw new Error(stepResult?.error || 'API call failed');
    }

    return (stepResult.data as { requestId?: string; productId?: string }) || {};
  }

  /**
   * Handle callback timeout
   */
  private async handleCallbackTimeout(enrollmentId: string): Promise<void> {
    await this.prisma.enrollment.update({
      where: { id: enrollmentId },
      data: {
        state: EnrollmentState.failed,
        stepData: {
          error: 'Callback timeout - no response received within expected time',
          failedAt: new Date().toISOString(),
        },
      },
    });
  }
}