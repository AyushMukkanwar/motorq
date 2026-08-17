import { EnrollmentState } from '@prisma/client';
import { BrandClient, BrandConfig, StepConfig, EnrollmentContext, StepExecutionResult, StepResult, CallbackPayload, CallbackInterpretation } from '../types';
export declare class GenericBrandClient implements BrandClient {
    readonly brand: string;
    readonly config: BrandConfig;
    private client;
    private dagEngine;
    private rateLimiter;
    private callbackTimers;
    constructor(config: BrandConfig);
    getAllSteps(): StepConfig[];
    getEntrySteps(): StepConfig[];
    getNextSteps(completedSteps: string[]): StepConfig[];
    getStepConfig(stepId: string): StepConfig | undefined;
    stepToState(stepId: string): EnrollmentState;
    getExecutionOrder(): StepConfig[];
    executeStep(stepId: string, enrollments: EnrollmentContext[]): Promise<StepExecutionResult>;
    protected executeBatch(stepId: string, enrollments: EnrollmentContext[], stepConfig: StepConfig): Promise<Map<string, StepResult>>;
    protected buildRequestBody(stepId: string, enrollment: EnrollmentContext): Record<string, unknown>;
    protected buildQueryParams(stepId: string, enrollment: EnrollmentContext): Record<string, unknown>;
    parseCallback(payload: unknown): CallbackPayload | null;
    interpretCallbackError(errorCode: string): CallbackInterpretation;
    getCallbackTimeout(): number;
    startCallbackTimeout(enrollmentId: string, callback: () => void): void;
    cancelCallbackTimeout(enrollmentId: string): void;
    private parseTimeout;
    private getErrorMessage;
    private getErrorCode;
}
