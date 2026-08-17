import { Queue } from 'bullmq';
export interface EnqueueOptions {
    brand: string;
    stepId: string;
}
export declare class EnrollmentProducer {
    private enrollmentQueue;
    private readonly logger;
    private prisma;
    constructor(enrollmentQueue: Queue);
    enqueue(options: EnqueueOptions): Promise<string>;
    enqueueUnique(key: string, options: EnqueueOptions): Promise<string>;
    hasPendingJob(brand: string, stepId: string): Promise<boolean>;
    enqueueIncomplete(): Promise<number>;
    getQueueStats(): Promise<{
        waiting: number;
        active: number;
        completed: number;
        failed: number;
        delayed: number;
    }>;
}
