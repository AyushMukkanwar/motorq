import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { BrandClient } from '../types';
import { DAGEngine } from '../dag/dag-engine';
import { EnrollmentService } from '../services/enrollment.service';

type StepData = Prisma.InputJsonValue;

interface EnrollmentJobData {
  // brand and stepId are required - we query ALL enrollments in that state
  brand: string;
  stepId: string;
}

/**
 * Enrollment processor - uses brand clients for all execution
 * Rate limiting, batching, DAG execution are all handled by brand client
 */
@Processor('enrollment')
export class EnrollmentProcessor extends WorkerHost {
  private readonly logger = new Logger(EnrollmentProcessor.name);
  private prisma: PrismaClient;
  private dagEngine: DAGEngine;

  constructor(
    @Inject('BRAND_CLIENTS') private brandClients: Map<string, BrandClient>,
    private enrollmentService: EnrollmentService,
  ) {
    super();
    this.prisma = new PrismaClient();
    this.dagEngine = new DAGEngine();
  }

  /**
   * Get brand client by name
   */
  private getBrandClient(brand: string): BrandClient | undefined {
    return this.brandClients.get(brand);
  }

  async process(job: Job<EnrollmentJobData>): Promise<unknown> {
    const { brand, stepId } = job.data;

    this.logger.log(`Processing step: ${brand}:${stepId}`);

    const brandClient = this.getBrandClient(brand);
    if (!brandClient) {
      throw new Error(`No brand client for: ${brand}`);
    }

    try {
      // Get all enrollments in this state
      const state = brandClient.stepToState(stepId);
      const enrollments = await this.prisma.enrollment.findMany({
        where: { brand, state },
      });

      if (enrollments.length === 0) {
        return { success: true, message: 'No enrollments to process' };
      }

      // Build contexts
      const contexts = enrollments.map((e) => ({
        enrollmentId: e.id,
        vin: e.vin,
        stepData: e.stepData as Record<string, unknown>,
        enrolledProducts: e.enrolledProducts,
        requestId: e.requestId,
      }));

      // Execute via brand client (handles rate limiting, batching)
      const result = await brandClient.executeStep(stepId, contexts);

      // Update each enrollment
      for (const enrollment of enrollments) {
        const stepResult = result.results.get(enrollment.id);
        await this.updateEnrollment(enrollment, stepId, stepResult, brandClient);
      }

      return result;
    } catch (error: unknown) {
      const err = error as Error;
      this.logger.error(`Error processing ${brand}:${stepId}: ${err.message}`);
      throw error;
    }
  }

  /**
   * Update enrollment after step completion
   */
  private async updateEnrollment(
    enrollment: { id: string; state: string; stepData: unknown; enrolledProducts: string[]; brand: string },
    stepId: string,
    stepResult: { success: boolean; error?: string; data?: unknown } | undefined,
    brandClient: BrandClient,
  ): Promise<void> {
    const stepData = (enrollment.stepData as Record<string, unknown>) || {};
    let nextState: EnrollmentState;
    let enrolledProducts: string[] = enrollment.enrolledProducts;

    if (stepResult?.success) {
      // Store step data
      if (stepId === 'get_products' && stepResult.data) {
        const data = stepResult.data as { products?: string[] };
        stepData.supportedProducts = data.products || [];
        enrolledProducts = data.products || [];
      }

      // Get next steps from DAG
      const completedSteps = this.getCompletedSteps(enrollment.state);
      const nextSteps = brandClient.getNextSteps([...completedSteps, stepId]);

      if (nextSteps.length === 0) {
        nextState = EnrollmentState.completed;
      } else {
        nextState = brandClient.stepToState(nextSteps[0].id);
      }

      // Start callback timeout for async steps
      if (nextSteps[0]?.type === 'async') {
        brandClient.startCallbackTimeout(enrollment.id, async () => {
          this.logger.warn(`Callback timeout for enrollment ${enrollment.id}`);
          await this.prisma.enrollment.update({
            where: { id: enrollment.id },
            data: {
              state: EnrollmentState.failed,
              stepData: { ...stepData, error: 'Callback timeout' } as StepData,
            },
          });
        });
      }
    } else {
      nextState = EnrollmentState.failed;
      stepData.error = stepResult?.error;
    }

    await this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: {
        state: nextState,
        stepData: stepData as StepData,
        enrolledProducts,
      },
    });

    // Enqueue next steps
    if (stepResult?.success) {
      const nextSteps = brandClient.getNextSteps([stepId]);
      for (const nextStep of nextSteps) {
        await this.enqueueStep(enrollment.brand, enrollment.id, nextStep.id);
      }
    }
  }

  /**
   * Map enrollment state to completed step(s)
   */
  private getCompletedSteps(state: string): string[] {
    const stateToStep: Record<string, string> = {
      validating_vin: 'validate_vin',
      getting_products: 'get_products',
      submitting_enrollment: 'submit_enrollment',
      awaiting_callback: 'submit_enrollment',
    };
    return stateToStep[state] ? [stateToStep[state]] : [];
  }

  /**
   * Enqueue a step for processing
   */
  private async enqueueStep(brand: string, _enrollmentId: string, stepId: string): Promise<void> {
    // Worker processes ALL enrollments in that state, not per-enrollment
    // _enrollmentId is kept for signature compatibility but not used
    const { EnrollmentProducer } = await import('./enrollment.producer');
    const producer = new EnrollmentProducer({} as any);
    await producer.enqueue({ brand, stepId });
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.log(`Job ${job.id} completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error): void {
    this.logger.error(`Job ${job.id} failed: ${error.message}`);
  }
}