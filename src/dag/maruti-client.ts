import { EnrollmentState } from '@prisma/client';
import { GenericBrandClient } from './brand-client';
import { BrandConfig } from '../types';

/**
 * Maruti Suzuki client
 * Extends GenericBrandClient with Maruti-specific API handling
 */
export class MarutiClient extends GenericBrandClient {
  constructor(config: BrandConfig) {
    // Ensure brand is maruti
    const marutiConfig = { ...config, brand: 'maruti' };
    super(marutiConfig);
  }

  /**
   * Build request body for Maruti specific endpoints
   */
  protected buildRequestBody(stepId: string, enrollment: { vin: string; enrollmentId: string; requestId: string; enrolledProducts: string[] }): Record<string, unknown> {
    switch (stepId) {
      case 'validate_vin':
        return { vims: [enrollment.vin] };

      case 'submit_enrollment':
        return {
          requestId: enrollment.requestId,
          vin: enrollment.vin,
          productIds: enrollment.enrolledProducts,
        };

      default:
        return { vin: enrollment.vin };
    }
  }

  /**
   * Build query params for Maruti specific endpoints
   */
  protected buildQueryParams(stepId: string, enrollment: { vin: string }): Record<string, unknown> {
    switch (stepId) {
      case 'get_products':
        return { vin: enrollment.vin };

      default:
        return { vin: enrollment.vin };
    }
  }

  /**
   * Maruti-specific callback error codes
   */
  interpretCallbackError(errorCode: string): { action: 'retry' | 'complete' | 'ignore' | 'fail'; message: string } {
    switch (errorCode) {
      case '6100':
        return { action: 'retry', message: 'Still processing, wait for next callback' };
      case '6700':
        return { action: 'complete', message: 'Successfully enrolled' };
      case '6800':
        return { action: 'ignore', message: 'Duplicate request, already enrolled' };
      default:
        return { action: 'fail', message: `Unknown error code: ${errorCode}` };
    }
  }
}

/**
 * Factory to create brand clients from configuration
 */
export class BrandClientFactory {
  create(config: BrandConfig): GenericBrandClient {
    switch (config.brand) {
      case 'maruti':
        return new MarutiClient(config);
      // Easy to add more brands:
      // case 'ford': return new FordClient(config);
      // case 'toyota': return new ToyotaClient(config);
      default:
        return new GenericBrandClient(config);
    }
  }
}