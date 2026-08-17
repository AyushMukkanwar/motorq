import { StepConfig } from '../types';
export declare class DAGEngine {
    getExecutionOrder(steps: StepConfig[]): StepConfig[];
    getReadySteps(steps: StepConfig[], completedSteps: string[]): StepConfig[];
    getEntrySteps(steps: StepConfig[]): StepConfig[];
    validateDAG(steps: StepConfig[]): {
        valid: boolean;
        errors: string[];
    };
}
