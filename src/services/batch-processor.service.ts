import { Injectable, Inject, Logger } from '@nestjs/common';
import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { BrandClient } from '../types';
import { EnrollmentService } from './enrollment.service';

@Injectable()
export class BatchProcessorService {
  private readonly logger = new Logger(BatchProcessorService.name);
  private prisma: PrismaClient;

  constructor(
    @Inject('BRAND_CLIENTS') private brandClients: Map<string, BrandClient>,
    private enrollmentService: EnrollmentService,
  ) {
    this.prisma = new PrismaClient();
  }

  /**
   * Get brand client by name
   */
  getBrandClient(brand: string): BrandClient | undefined {
    return this.brandClients.get(brand);
  }

  /**
   * Process a step for enrollments
   */
  async processStep(
    brand: string,
    stepId: string,
    enrollmentIds: string[],
  ): Promise<{ success: boolean; results: Map<string, unknown> }> {
    const brandClient = this.getBrandClient(brand);
    if (!brandClient) {
      this.logger.error(`No brand client for: ${brand}`);
      return { success: false, results: new Map() };
    }

    // Build enrollment contexts
    const enrollments = await Promise.all(
      enrollmentIds.map(async (id) => {
        const enrollment = await this.prisma.enrollment.findUnique({
          where: { id },
        });

        return {
          enrollmentId: id,
          vin: enrollment?.vin || '',
          stepData: (enrollment?.stepData as Record<string, unknown>) || {},
          enrolledProducts: enrollment?.enrolledProducts || [],
          requestId: enrollment?.requestId || '',
        };
      }),
    );

    // Execute via brand client (handles rate limiting, batching internally)
    const result = await brandClient.executeStep(stepId, enrollments);

    return {
      success: result.success,
      results: result.results,
    };
  }

  /**
   * Get next ready steps for an enrollment using DAG
   */
  async getNextSteps(brand: string, enrollmentId: string): Promise<string[]> {
    const brandClient = this.getBrandClient(brand);
    if (!brandClient) return [];

    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
    });

    if (!enrollment) return [];

    const completedSteps = this.getCompletedSteps(enrollment.state, brandClient);
    const nextSteps = brandClient.getNextSteps(completedSteps);

    return nextSteps.map((s) => s.id);
  }

  /**
   * Map enrollment state to completed step(s)
   */
  private getCompletedSteps(state: string, brandClient: BrandClient): string[] {
    // Map state to step ID
    // This could be stored in enrollment.stepData for better tracking
    const stateToStep: Record<string, string> = {
      validating_vin: 'validate_vin',
      getting_products: 'get_products',
      submitting_enrollment: 'submit_enrollment',
      awaiting_callback: 'submit_enrollment',
      creating_record: 'create_record',
      notifying: 'notify',
    };

    return stateToStep[state] ? [stateToStep[state]] : [];
  }

  /**
   * Update enrollment after step completion
   */
  async updateEnrollment(
    enrollmentId: string,
    stepId: string,
    stepResult: { success: boolean; error?: string; data?: unknown },
  ): Promise<EnrollmentState> {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
    });

    if (!enrollment) throw new Error('Enrollment not found');

    const brandClient = this.getBrandClient(enrollment.brand);
    if (!brandClient) throw new Error(`No brand client for: ${enrollment.brand}`);

    const stepData = (enrollment.stepData as Record<string, unknown>) || {};
    let nextState: EnrollmentState;
    let enrolledProducts = enrollment.enrolledProducts;

    if (stepResult.success) {
      // Store step data
      if (stepId === 'get_products' && stepResult.data) {
        const data = stepResult.data as { products?: string[] };
        stepData.supportedProducts = data.products || [];
        enrolledProducts = data.products || [];
      }
      if (stepId === 'validate_vin') {
        stepData.validated = true;
      }

      // Get next steps from DAG
      const completedSteps = this.getCompletedSteps(enrollment.state, brandClient);
      const nextSteps = brandClient.getNextSteps([...completedSteps, stepId]);

      if (nextSteps.length === 0) {
        nextState = EnrollmentState.completed;
      } else {
        nextState = brandClient.stepToState(nextSteps[0].id);
      }
    } else {
      nextState = EnrollmentState.failed;
      stepData.error = stepResult.error;
    }

    await this.prisma.enrollment.update({
      where: { id: enrollmentId },
      data: {
        state: nextState,
        stepData: stepData as Prisma.InputJsonValue,
        enrolledProducts,
      },
    });

    return nextState;
  }
}