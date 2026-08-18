import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { BrandClient } from '../types';
import { WebhookReceiverStrategy, AggregationRule } from './strategies/webhook-receiver.strategy';

export interface WebhookRoutingResult {
  success: boolean;
  processed: boolean;
  action: 'proceed' | 'waiting' | 'failed';
  message: string;
  nextStep?: string;
  proceedEnrollmentIds?: string[];
}

interface StepWebhookConfig {
  stepId: string;
  aggregationRule: AggregationRule;
  nextStep: string;
  successCodes: string[];
  failureCodes: string[];
}

/**
 * Global Webhook Router
 *
 * Central endpoint that receives async callbacks from all brands,
 * correlates them using requestId, updates DB state, evaluates
 * aggregation rules, and resumes DAG when rules are satisfied.
 *
 * Architecture:
 * - One router per brand (registered at app startup)
 * - Each router knows which steps have webhook configs
 * - When callback arrives, router:
 *   1. Correlates to enrollment via requestId
 *   2. Stores callback record
 *   3. Evaluates aggregation rule for that step
 *   4. If satisfied, pushes VIN to next step's queue
 */
@Injectable()
export class WebhookRouter {
  private readonly logger = new Logger(WebhookRouter.name);
  private prisma: PrismaClient;

  constructor(
    private brand: string,
    private brandClient: BrandClient,
    private enrollmentProducer: {
      enqueue: (job: { brand: string; stepId: string; vin?: string; enrollmentId?: string }) => Promise<void>;
    },
    webhookConfigs: StepWebhookConfig[],
    prisma?: PrismaClient,
  ) {
    this.prisma = prisma || new PrismaClient();
    this.webhookConfigs = new Map(webhookConfigs.map((c) => [c.stepId, c]));
  }

  private webhookConfigs: Map<string, StepWebhookConfig>;

  /**
   * Route an incoming webhook callback
   */
  async handleCallback(
    payload: {
      requestId: string;
      productId: string;
      vin: string;
      status: string;
      errorCode?: string;
    },
  ): Promise<WebhookRoutingResult> {
    this.logger.log(
      `WebhookRouter[${this.brand}] processing callback: requestId=${payload.requestId}, ` +
      `productId=${payload.productId}, vin=${payload.vin}, errorCode=${payload.errorCode}`,
    );

    // Step 1: Find enrollment by requestId
    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        requestId: { contains: payload.requestId.split('-').slice(0, 3).join('-') },
        brand: this.brand,
      },
      include: { callbacks: true },
    });

    if (!enrollment) {
      // Try alternate lookup by step-specific requestId
      const enrollmentByStep = await this.prisma.enrollment.findFirst({
        where: {
          brand: this.brand,
          vin: payload.vin,
          state: EnrollmentState.awaiting_callback,
        },
        include: { callbacks: true },
      });

      if (!enrollmentByStep) {
        this.logger.warn(`No enrollment found for callback: ${JSON.stringify(payload)}`);
        return {
          success: false,
          processed: false,
          action: 'failed',
          message: 'Enrollment not found',
        };
      }

      // Use the found enrollment for processing
      void enrollmentByStep; // Will be assigned below if needed
    }

    // Use the matched enrollment
    const matchedEnrollment = enrollment || await this.prisma.enrollment.findFirst({
      where: {
        brand: this.brand,
        vin: payload.vin,
        state: EnrollmentState.awaiting_callback,
      },
      include: { callbacks: true },
    });

    if (!matchedEnrollment) {
      return {
        success: false,
        processed: false,
        action: 'failed',
        message: 'Could not match callback to enrollment',
      };
    }

    // Step 2: Cancel callback timeout
    this.brandClient.cancelCallbackTimeout(matchedEnrollment.id);

    // Step 3: Get current step from stepData
    const currentStep = matchedEnrollment.stepData as Record<string, unknown>;
    const stepId = currentStep.currentStep as string;

    // Step 4: Get webhook config for this step
    const webhookConfig = this.webhookConfigs.get(stepId);
    if (!webhookConfig) {
      this.logger.warn(`No webhook config found for step: ${stepId}`);
      return {
        success: false,
        processed: false,
        action: 'failed',
        message: `No webhook config for step: ${stepId}`,
      };
    }

    // Step 5: Store callback record
    await this.prisma.enrollmentCallback.create({
      data: {
        enrollmentId: matchedEnrollment.id,
        requestId: payload.requestId,
        productId: payload.productId,
        vin: payload.vin,
        status: payload.status,
        errorCode: payload.errorCode,
      },
    });

    // Step 6: Interpret error code
    const interpretation = this.brandClient.interpretCallbackError(payload.errorCode || '');
    this.logger.log(
      `Callback interpretation for enrollment ${matchedEnrollment.id}: ` +
      `${interpretation.action} - ${interpretation.message}`,
    );

    // Step 7: Evaluate aggregation rule
    const result = await this.evaluateAggregation(
      matchedEnrollment.id,
      stepId,
      webhookConfig,
      payload,
      interpretation.action,
    );

    return result;
  }

  /**
   * Evaluate aggregation rule and decide whether to proceed
   */
  private async evaluateAggregation(
    enrollmentId: string,
    stepId: string,
    webhookConfig: StepWebhookConfig,
    latestCallback: { productId: string; errorCode?: string; requestId: string },
    callbackAction: 'retry' | 'complete' | 'ignore' | 'fail',
  ): Promise<WebhookRoutingResult> {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { callbacks: true },
    });

    if (!enrollment) {
      return { success: false, processed: false, action: 'failed', message: 'Enrollment not found' };
    }

    // Get all callbacks for this step
    const allCallbacks = enrollment.callbacks.filter(
      (c) => c.requestId.includes(stepId) || c.requestId === latestCallback.requestId,
    );

    // If immediate failure, fail the enrollment
    if (callbackAction === 'fail') {
      await this.prisma.enrollment.update({
        where: { id: enrollmentId },
        data: {
          state: EnrollmentState.failed,
          stepData: {
            error: `Callback failed: ${latestCallback.errorCode}`,
            failedStep: stepId,
            failedAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
        },
      });

      return {
        success: false,
        processed: true,
        action: 'failed',
        message: `Enrollment failed due to error code: ${latestCallback.errorCode}`,
      };
    }

    // Apply aggregation rule based on callback type
    const callbacksWithResult = [...allCallbacks];

    // Determine if rule is satisfied
    const isSatisfied = this.evaluateRule(webhookConfig.aggregationRule, callbacksWithResult, latestCallback);

    if (isSatisfied) {
      this.logger.log(
        `Aggregation satisfied for enrollment ${enrollmentId} step ${stepId}, ` +
        `proceeding to next step: ${webhookConfig.nextStep}`,
      );

      // Update enrollment state to next step
      await this.prisma.enrollment.update({
        where: { id: enrollmentId },
        data: {
          state: webhookConfig.nextStep as EnrollmentState,
          stepData: {
            previousStep: stepId,
            completedAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
        },
      });

      // Push to next step's queue
      if (webhookConfig.nextStep) {
        await this.enrollmentProducer.enqueue({
          brand: this.brand,
          stepId: webhookConfig.nextStep,
          enrollmentId: enrollmentId,
          vin: enrollment.vin,
        });
      }

      return {
        success: true,
        processed: true,
        action: 'proceed',
        message: `Aggregation satisfied, proceeding to ${webhookConfig.nextStep}`,
        nextStep: webhookConfig.nextStep,
        proceedEnrollmentIds: [enrollmentId],
      };
    }

    // Rule not satisfied yet - continue waiting
    this.logger.log(
      `Aggregation not yet satisfied for enrollment ${enrollmentId}: ` +
      `${allCallbacks.length} callbacks received, waiting for more`,
    );

    // If callbackAction is 'complete' or 'ignore', still waiting for more
    // If callbackAction is 'retry', also waiting

    return {
      success: true,
      processed: true,
      action: 'waiting',
      message: `Waiting for more callbacks. ${allCallbacks.length} received so far.`,
    };
  }

  /**
   * Evaluate aggregation rule
   */
  private evaluateRule(
    rule: AggregationRule,
    callbacks: Array<{ productId: string; errorCode?: string; status: string }>,
    latestCallback: { productId: string; errorCode?: string },
  ): boolean {
    const successCodes = rule.successCodes || ['6700'];
    const successCallbacks = callbacks.filter((c) => successCodes.includes(c.errorCode || ''));

    // Add latest callback to check if it satisfies
    const latestIsSuccess = successCodes.includes(latestCallback.errorCode || '');
    const totalSuccess = latestIsSuccess ? successCallbacks.length + 1 : successCallbacks.length;

    switch (rule.type) {
      case 'count':
        return totalSuccess >= (rule.count || 1);

      case 'all_products':
        const expectedProducts = rule.expectedProducts || [];
        const successProducts = successCallbacks
          .map((c) => c.productId)
          .concat(latestIsSuccess ? [latestCallback.productId] : []);
        return expectedProducts.every((p) => successProducts.includes(p));

      case 'percentage':
        const total = callbacks.length + 1;
        return total > 0 && (totalSuccess / total) * 100 >= (rule.percentage || 100);

      case 'any':
        return latestIsSuccess || successCallbacks.length > 0;

      default:
        return false;
    }
  }
}

/**
 * Factory for creating WebhookRouter instances per brand
 */
export class WebhookRouterFactory {
  constructor(
    private enrollmentProducer: {
      enqueue: (job: { brand: string; stepId: string; vin?: string; enrollmentId?: string }) => Promise<void>;
    },
    private prisma?: PrismaClient,
  ) {}

  createRouter(
    brand: string,
    brandClient: BrandClient,
    webhookConfigs: StepWebhookConfig[],
  ): WebhookRouter {
    return new WebhookRouter(brand, brandClient, this.enrollmentProducer, webhookConfigs, this.prisma);
  }
}