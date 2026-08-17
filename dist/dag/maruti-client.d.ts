import { GenericBrandClient } from './brand-client';
import { BrandConfig } from '../types';
export declare class MarutiClient extends GenericBrandClient {
    constructor(config: BrandConfig);
    protected buildRequestBody(stepId: string, enrollment: {
        vin: string;
        enrollmentId: string;
        requestId: string;
        enrolledProducts: string[];
    }): Record<string, unknown>;
    protected buildQueryParams(stepId: string, enrollment: {
        vin: string;
    }): Record<string, unknown>;
    interpretCallbackError(errorCode: string): {
        action: 'retry' | 'complete' | 'ignore' | 'fail';
        message: string;
    };
}
export declare class BrandClientFactory {
    create(config: BrandConfig): GenericBrandClient;
}
