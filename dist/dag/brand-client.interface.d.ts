import { EnrollmentState } from '@prisma/client';
import { BrandClient, StepConfig, EnrollmentContext, StepExecutionResult, CallbackPayload, CallbackInterpretation } from '../types';
export declare abstract class AbstractBrandClient implements BrandClient {
    abstract readonly brand: string;
    abstract executeStep(stepId: string, enrollments: EnrollmentContext[]): Promise<StepExecutionResult>;
    abstract parseCallback(payload: unknown): CallbackPayload | null;
    abstract interpretCallbackError(errorCode: string): CallbackInterpretation;
    abstract getAllSteps(): StepConfig[];
    abstract getEntrySteps(): StepConfig[];
    abstract stepToState(stepId: string): EnrollmentState;
    getStepConfig(stepId: string): StepConfig | undefined;
}
