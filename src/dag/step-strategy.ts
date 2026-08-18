import { EnrollmentContext, StepExecutionResult, StepConfig } from '../types';

/**
 * Step execution context passed to strategies
 */
export interface StepExecutionContext {
  stepId: string;
  stepConfig: StepConfig;
  enrollments: EnrollmentContext[];
  brand: string;
}

/**
 * Result from executing a step strategy
 */
export interface StepStrategyResult {
  success: boolean;
  processedCount: number;
  results: StepExecutionResult;
  /** Whether to push to next queue immediately */
  pushToNext: boolean;
  /** Enrollment IDs that should proceed to next step */
  proceedEnrollmentIds?: string[];
}

/**
 * Abstract base for all step execution strategies.
 * Each strategy defines how a step type is executed and when/if to proceed.
 */
export abstract class StepStrategy {
  abstract readonly type: 'sync' | 'async' | 'webhook';

  /**
   * Execute the step for given enrollments.
   * Returns whether processing was successful and if DAG should proceed.
   */
  abstract execute(context: StepExecutionContext): Promise<StepStrategyResult>;

  /**
   * Optional hook called after execution completes
   */
  onComplete?(context: StepExecutionContext, result: StepStrategyResult): Promise<void>;
}

/**
 * Strategy registry for looking up strategies by step type
 */
export class StepStrategyRegistry {
  private strategies = new Map<string, StepStrategy>();

  register(stepType: string, strategy: StepStrategy): void {
    this.strategies.set(stepType, strategy);
  }

  get(stepType: string): StepStrategy | undefined {
    return this.strategies.get(stepType);
  }

  /**
   * Get strategy for a step config based on its type field
   */
  getForStepConfig(stepConfig: StepConfig): StepStrategy | undefined {
    return this.get(stepConfig.type);
  }
}