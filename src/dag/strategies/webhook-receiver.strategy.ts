import { EnrollmentContext, StepConfig } from '../../types';
import {
  StepStrategy,
  StepExecutionContext,
  StepStrategyResult,
} from '../step-strategy';

/**
 * Webhook Receiver Strategy (Passive/Pass-through)
 *
 * This is NOT a traditional step that executes. Instead, it configures how
 * the Global Webhook Router should handle callbacks for this step's parent async step.
 *
 * The webhook router uses this strategy to:
 * 1. Determine which enrollments to correlate via requestId
 * 2. Define aggregation rules (e.g., wait for N callbacks before proceeding)
 * 3. Define when the aggregation is satisfied
 *
 * Use for: Define callback aggregation logic for async steps like submit_enrollment
 *
 * Example JSON config:
 * {
 *   "id": "submit_enrollment_callbacks",
 *   "type": "webhook",
 *   "aggregatesStep": "submit_enrollment",
 *   "aggregationRule": {
 *     "type": "count",
 *     "count": 3,  // Wait for 3 product acknowledgments
 *     "successCodes": ["6700"]
 *   },
 *   "onSatisfied": {
 *     "nextStep": "create_record",
 *     "pushToQueue": true
 *   }
 * }
 */
export interface AggregationRule {
  /** Type of aggregation */
  type: 'count' | 'all_products' | 'percentage' | 'any';
  /** For 'count' type: number of successful callbacks needed */
  count?: number;
  /** For 'all_products' type: list of expected productIds */
  expectedProducts?: string[];
  /** For 'percentage' type: required success percentage */
  percentage?: number;
  /** Error codes that indicate success */
  successCodes?: string[];
  /** Error codes that indicate failure (stop waiting) */
  failureCodes?: string[];
}

export interface WebhookReceiverConfig {
  /** The async step this webhook receiver handles callbacks for */
  aggregatesStep: string;
  /** How to aggregate callbacks before proceeding */
  aggregationRule: AggregationRule;
  /** What to do when aggregation is satisfied */
  onSatisfied: {
    /** Step ID to proceed to */
    nextStep: string;
    /** Whether to push to queue */
    pushToQueue: boolean;
    /** Optional custom data to include */
    data?: Record<string, unknown>;
  };
  /** Optional: timeout in ms for receiving all callbacks */
  timeoutMs?: number;
}

export class WebhookReceiverStrategy extends StepStrategy {
  readonly type: 'webhook' = 'webhook';
  readonly config: WebhookReceiverConfig;

  constructor(config: WebhookReceiverConfig) {
    super();
    this.config = config;
  }

  /**
   * Webhook receiver doesn't execute in the normal step flow.
   * It provides configuration to the webhook router instead.
   * This method should not be called - it's a no-op.
   */
  async execute(context: StepExecutionContext): Promise<StepStrategyResult> {
    throw new Error(
      'WebhookReceiverStrategy.execute() should not be called directly. ' +
      'Use getAggregationRule() and getNextStepConfig() instead.',
    );
  }

  /**
   * Check if a callback satisfies the success criteria
   */
  isSuccessCallback(errorCode: string | undefined): boolean {
    const successCodes = this.config.aggregationRule.successCodes || ['6700'];
    return successCodes.includes(errorCode || '');
  }

  /**
   * Check if a callback indicates permanent failure
   */
  isFailureCallback(errorCode: string | undefined): boolean {
    const failureCodes = this.config.aggregationRule.failureCodes || [];
    return failureCodes.includes(errorCode || '');
  }

  /**
   * Evaluate if aggregation rule is satisfied based on received callbacks
   */
  isAggregationSatisfied(callbacks: Array<{ productId: string; errorCode?: string }>): boolean {
    const rule = this.config.aggregationRule;

    switch (rule.type) {
      case 'count': {
        // Count successful callbacks
        const successCount = callbacks.filter((c) => this.isSuccessCallback(c.errorCode)).length;
        return successCount >= (rule.count || 1);
      }

      case 'all_products': {
        // All expected products must have successful callbacks
        const expectedProducts = rule.expectedProducts || [];
        const successProducts = callbacks
          .filter((c) => this.isSuccessCallback(c.errorCode))
          .map((c) => c.productId);

        return expectedProducts.every((productId) => successProducts.includes(productId));
      }

      case 'percentage': {
        // Required percentage of callbacks must be successful
        const total = callbacks.length;
        if (total === 0) return false;
        const successCount = callbacks.filter((c) => this.isSuccessCallback(c.errorCode)).length;
        return (successCount / total) * 100 >= (rule.percentage || 100);
      }

      case 'any': {
        // Any successful callback triggers proceed
        return callbacks.some((c) => this.isSuccessCallback(c.errorCode));
      }

      default:
        return false;
    }
  }

  /**
   * Get the step to proceed to when aggregation is satisfied
   */
  getNextStep(): string {
    return this.config.onSatisfied.nextStep;
  }

  /**
   * Check if should push to queue when satisfied
   */
  shouldPushToQueue(): boolean {
    return this.config.onSatisfied.pushToQueue;
  }
}