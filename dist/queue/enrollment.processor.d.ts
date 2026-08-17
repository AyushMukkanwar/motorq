import { WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BrandClient } from '../types';
import { EnrollmentService } from '../services/enrollment.service';
interface EnrollmentJobData {
    brand: string;
    stepId: string;
}
export declare class EnrollmentProcessor extends WorkerHost {
    private brandClients;
    private enrollmentService;
    private readonly logger;
    private prisma;
    private dagEngine;
    constructor(brandClients: Map<string, BrandClient>, enrollmentService: EnrollmentService);
    private getBrandClient;
    process(job: Job<EnrollmentJobData>): Promise<unknown>;
    private updateEnrollment;
    private getCompletedSteps;
    private enqueueStep;
    onCompleted(job: Job): void;
    onFailed(job: Job, error: Error): void;
}
export {};
