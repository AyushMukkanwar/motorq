import { BrandClient, StepConfig } from '../types';
export declare class ConfigService {
    private brandClients;
    registerBrandClient(client: BrandClient): void;
    getBrandClient(brand: string): BrandClient | undefined;
    getStepConfig(brand: string, stepId: string): StepConfig | undefined;
    getAllSteps(brand: string): StepConfig[];
    getFirstStep(brand: string): StepConfig | undefined;
    getNextStep(brand: string, currentStepId: string): StepConfig | undefined;
    getDefaultRateLimit(): {
        requestsPerSecond: number;
        batchSize: number;
    };
    getRetryConfig(): {
        maxAttempts: number;
        initialDelay: string;
        maxDelay: string;
        multiplier: number;
    };
}
