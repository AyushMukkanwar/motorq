import { GenericBrandClient } from './brand-client';
import { EnrollmentContext } from '../types';
import { StepResult } from '../types';
export declare class MockMarutiClient extends GenericBrandClient {
    private mockDelay;
    constructor();
    executeStep(stepId: string, contexts: EnrollmentContext[]): Promise<{
        success: boolean;
        results: Map<string, StepResult>;
        rateLimitDelay?: number;
    }>;
    private mockApiCall;
    private sleep;
    simulateCallback(enrollmentId: string, requestId: string, success?: boolean): Promise<void>;
}
