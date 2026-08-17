import { StepResult } from '../types';
export interface ValidateVinRequest {
    vins: string[];
}
export interface ValidateVinResponse {
    validVins: string[];
    invalidVins: {
        vin: string;
        reason: string;
    }[];
}
export interface GetProductsResponse {
    vin: string;
    products: string[];
}
export interface SubmitEnrollmentRequest {
    requestId: string;
    vin: string;
    products: string[];
}
export interface SubmitEnrollmentResponse {
    requestId: string;
    accepted: boolean;
}
export interface MarutiCallbackPayload {
    requestId: string;
    productId: string;
    vin: string;
    status: string;
    errorCode?: string;
}
export declare class MarutiClient {
    private client;
    constructor();
    validateVinBatch(vins: string[]): Promise<StepResult>;
    getSupportedProducts(vin: string): Promise<StepResult>;
    submitEnrollment(requestId: string, vin: string, products: string[]): Promise<StepResult>;
    parseCallback(payload: any): MarutiCallbackPayload | null;
    handleCallbackErrorCode(errorCode: string): {
        action: 'retry' | 'complete' | 'ignore' | 'fail';
        message: string;
    };
}
