import { EnrollmentState } from '@prisma/client';
import { BrandClient } from '../types';
import { EnrollmentService } from './enrollment.service';
export declare class BatchProcessorService {
    private brandClients;
    private enrollmentService;
    private readonly logger;
    private prisma;
    constructor(brandClients: Map<string, BrandClient>, enrollmentService: EnrollmentService);
    getBrandClient(brand: string): BrandClient | undefined;
    processStep(brand: string, stepId: string, enrollmentIds: string[]): Promise<{
        success: boolean;
        results: Map<string, unknown>;
    }>;
    getNextSteps(brand: string, enrollmentId: string): Promise<string[]>;
    private getCompletedSteps;
    updateEnrollment(enrollmentId: string, stepId: string, stepResult: {
        success: boolean;
        error?: string;
        data?: unknown;
    }): Promise<EnrollmentState>;
}
