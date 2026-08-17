import { Injectable, Inject, Logger } from '@nestjs/common';
import { PrismaClient, EnrollmentState } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { BrandClient } from '../types';
import { isTerminalState, isRetryableState } from '../enums/enrollment-state.enum';

export interface EnrollVehicleInput {
  vin: string;
  brand?: string;
  userId?: string;
}

export interface EnrollmentResult {
  success: boolean;
  enrollmentId?: string;
  error?: string;
}

@Injectable()
export class EnrollmentService {
  private readonly logger = new Logger(EnrollmentService.name);
  private prisma: PrismaClient;

  constructor(
    @Inject('BRAND_CLIENTS') private brandClients: Map<string, BrandClient>,
  ) {
    this.prisma = new PrismaClient();
  }

  private getBrandClient(brand: string): BrandClient | undefined {
    return this.brandClients.get(brand);
  }

  /**
   * Enroll a list of vehicles
   */
  async enrollVehicles(inputs: EnrollVehicleInput[]): Promise<EnrollmentResult[]> {
    const results: EnrollmentResult[] = [];

    for (const input of inputs) {
      try {
        const result = await this.enrollSingleVehicle(input);
        results.push(result);
      } catch (error: unknown) {
        const err = error as Error;
        results.push({
          success: false,
          error: err.message,
        });
      }
    }

    return results;
  }

  /**
   * Enroll a single vehicle
   */
  async enrollSingleVehicle(input: EnrollVehicleInput): Promise<EnrollmentResult> {
    const { vin, brand = 'maruti' } = input;

    const brandClient = this.getBrandClient(brand);
    if (!brandClient) {
      return {
        success: false,
        error: `No client found for brand: ${brand}`,
      };
    }

    // Check if already enrolled
    const existing = await this.prisma.enrollment.findUnique({
      where: { vin },
    });

    if (existing && !isRetryableState(existing.state)) {
      return {
        success: false,
        enrollmentId: existing.id,
        error: `Vehicle already enrolled with state: ${existing.state}`,
      };
    }

    // Get entry step from DAG
    const entrySteps = brandClient.getEntrySteps();
    if (entrySteps.length === 0) {
      return {
        success: false,
        error: `No entry steps found for brand: ${brand}`,
      };
    }

    const enrollment = existing
      ? await this.resumeEnrollment(existing)
      : await this.createEnrollment(vin, brand, entrySteps[0].id);

    return {
      success: true,
      enrollmentId: enrollment.id,
    };
  }

  /**
   * Create a new enrollment record
   */
  private async createEnrollment(vin: string, brand: string, initialStepId: string) {
    const requestId = `${brand}-${uuidv4()}`;
    const brandClient = this.getBrandClient(brand);
    const initialState = brandClient?.stepToState(initialStepId) || 'pending';

    return this.prisma.enrollment.create({
      data: {
        vin,
        requestId,
        brand,
        state: initialState as EnrollmentState,
        stepData: {},
        enrolledProducts: [],
      },
    });
  }

  /**
   * Resume an existing enrollment
   */
  private async resumeEnrollment(existing: { id: string; state: string; vin: string }) {
    this.logger.log(`Resuming enrollment ${existing.id} for VIN ${existing.vin}`);

    if (existing.state === EnrollmentState.failed) {
      return this.prisma.enrollment.update({
        where: { id: existing.id },
        data: {
          retryCount: { increment: 1 },
        },
      });
    }

    return existing;
  }

  /**
   * Get enrollment by ID
   */
  async getEnrollment(id: string) {
    return this.prisma.enrollment.findUnique({
      where: { id },
    });
  }

  /**
   * Get enrollment by VIN
   */
  async getEnrollmentByVin(vin: string) {
    return this.prisma.enrollment.findUnique({
      where: { vin },
    });
  }

  /**
   * Update enrollment state
   */
  async updateState(
    id: string,
    state: EnrollmentState,
    stepData?: object,
    enrolledProducts?: string[],
    errorInfo?: object,
  ) {
    const updateData: Record<string, unknown> = { state };

    if (stepData !== undefined) {
      updateData.stepData = stepData;
    }

    if (enrolledProducts !== undefined) {
      updateData.enrolledProducts = enrolledProducts;
    }

    if (errorInfo !== undefined) {
      updateData.errorInfo = errorInfo;
    }

    return this.prisma.enrollment.update({
      where: { id },
      data: updateData as Parameters<typeof this.prisma.enrollment.update>[0]['data'],
    });
  }

  /**
   * Get enrollments in non-terminal states (for recovery)
   */
  async getIncompleteEnrollments() {
    return this.prisma.enrollment.findMany({
      where: {
        state: {
          in: [
            'pending',
            'validating_vin',
            'getting_products',
            'submitting_enrollment',
            'awaiting_callback',
            'failed',
          ] as EnrollmentState[],
        },
        OR: [
          { state: EnrollmentState.failed, retryCount: { lt: 3 } },
          { state: { notIn: [EnrollmentState.failed, EnrollmentState.failed_permanent] } },
        ],
      },
    });
  }

  /**
   * Add a callback record
   */
  async addCallback(data: {
    enrollmentId: string;
    requestId: string;
    productId: string;
    vin: string;
    status: string;
    errorCode?: string;
  }) {
    await this.prisma.enrollmentCallback.create({
      data,
    });
  }

  /**
   * Get all callbacks for an enrollment
   */
  async getCallbacks(enrollmentId: string) {
    return this.prisma.enrollmentCallback.findMany({
      where: { enrollmentId },
    });
  }

  /**
   * Check if all products are enrolled
   */
  async checkAllProductsEnrolled(enrollmentId: string): Promise<boolean> {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { callbacks: true },
    });

    if (!enrollment) return false;

    const expectedProducts = enrollment.enrolledProducts || [];
    const enrolledCallbacks = enrollment.callbacks.filter(
      (c) => c.errorCode === '6700',
    );

    return expectedProducts.every((productId) =>
      enrolledCallbacks.some((c) => c.productId === productId),
    );
  }
}