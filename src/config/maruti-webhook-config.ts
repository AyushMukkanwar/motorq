import { AggregationRule } from '../dag/strategies/webhook-receiver.strategy';

/**
 * Maruti Brand Webhook Configuration
 *
 * Defines webhook routing rules for Maruti's async steps.
 * Each async step that requires callbacks should have a corresponding
 * webhook config that tells the router how to aggregate callbacks.
 */
export interface MarutiWebhookStepConfig {
  /** The async step this webhook handles callbacks for */
  stepId: string;
  /** Aggregation rule for this step's callbacks */
  aggregation: {
    type: 'count' | 'all_products' | 'percentage' | 'any';
    /** Number of successful callbacks needed (for 'count' type) */
    count?: number;
    /** Expected product IDs (for 'all_products' type) */
    expectedProducts?: string[];
    /** Required success percentage (for 'percentage' type) */
    percentage?: number;
    /** Error codes that indicate success */
    successCodes?: string[];
    /** Error codes that indicate failure (fail enrollment immediately) */
    failureCodes?: string[];
  };
  /** What step to proceed to when aggregation is satisfied */
  nextStep: string;
}

export const MARUTI_WEBHOOK_CONFIG: MarutiWebhookStepConfig[] = [
  {
    stepId: 'submit_enrollment',
    aggregation: {
      // Wait for all 3 products to be successfully enrolled (error code 6700)
      type: 'all_products',
      expectedProducts: ['product_1', 'product_2', 'product_3'],
      successCodes: ['6700'],
      failureCodes: ['6000', '6101', '6200'], // Permanent failure codes
    },
    nextStep: 'create_record',
  },
];

/**
 * Convert Maruti webhook config to WebhookRouter format
 */
export function toWebhookRouterConfig(
  config: MarutiWebhookStepConfig,
): { stepId: string; aggregationRule: AggregationRule; nextStep: string; successCodes: string[]; failureCodes: string[] } {
  return {
    stepId: config.stepId,
    aggregationRule: {
      type: config.aggregation.type,
      count: config.aggregation.count,
      expectedProducts: config.aggregation.expectedProducts,
      percentage: config.aggregation.percentage,
      successCodes: config.aggregation.successCodes,
      failureCodes: config.aggregation.failureCodes,
    },
    nextStep: config.nextStep,
    successCodes: config.aggregation.successCodes || ['6700'],
    failureCodes: config.aggregation.failureCodes || [],
  };
}