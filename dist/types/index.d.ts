import { EnrollmentState } from '@prisma/client';
export interface RateLimitConfig {
    requestsPerSecond: number;
    batchSize?: number;
}
export interface StepConfig {
    id: string;
    name: string;
    type: 'sync' | 'async';
    dependencies: string[];
    rateLimit: RateLimitConfig;
    endpoint: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    timeout?: string;
    retryable?: boolean;
}
export interface BrandConfig {
    brand: string;
    api: {
        baseUrl: string;
        auth: {
            type: 'api_key' | 'bearer';
            header: string;
            key: string;
        };
        timeout: string;
    };
    steps: StepConfig[];
    callback?: {
        timeout: string;
        maxRetries?: number;
    };
}
export interface EnrollmentContext {
    enrollmentId: string;
    vin: string;
    stepData: Record<string, unknown>;
    enrolledProducts: string[];
    requestId: string;
}
export interface StepResult {
    success: boolean;
    data?: unknown;
    error?: string;
    errorCode?: string;
}
export interface StepExecutionResult {
    success: boolean;
    results: Map<string, StepResult>;
    failedCount: number;
    successCount: number;
}
export interface CallbackPayload {
    requestId: string;
    productId: string;
    vin: string;
    status: string;
    errorCode?: string;
}
export interface CallbackInterpretation {
    action: 'retry' | 'complete' | 'ignore' | 'fail';
    message: string;
}
export interface BrandClient {
    readonly brand: string;
    readonly config: BrandConfig;
    getAllSteps(): StepConfig[];
    getEntrySteps(): StepConfig[];
    getNextSteps(completedSteps: string[]): StepConfig[];
    getStepConfig(stepId: string): StepConfig | undefined;
    stepToState(stepId: string): EnrollmentState;
    executeStep(stepId: string, enrollments: EnrollmentContext[]): Promise<StepExecutionResult>;
    parseCallback(payload: unknown): CallbackPayload | null;
    interpretCallbackError(errorCode: string): CallbackInterpretation;
    startCallbackTimeout(enrollmentId: string, onTimeout: () => void): void;
    cancelCallbackTimeout(enrollmentId: string): void;
    getCallbackTimeout(): number;
}
export interface BrandClientFactory {
    create(config: BrandConfig): BrandClient;
}
