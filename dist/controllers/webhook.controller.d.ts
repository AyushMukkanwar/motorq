import { BrandClient } from '../types';
import { EnrollmentService } from '../services/enrollment.service';
import { EnrollmentProducer } from '../queue/enrollment.producer';
interface CallbackDto {
    requestId: string;
    productId: string;
    vin: string;
    status: string;
    errorCode?: string;
}
export declare class WebhookController {
    private brandClients;
    private enrollmentService;
    private enrollmentProducer;
    private readonly logger;
    private prisma;
    constructor(brandClients: Map<string, BrandClient>, enrollmentService: EnrollmentService, enrollmentProducer: EnrollmentProducer);
    handleMarutiCallback(payload: CallbackDto, signature: string): Promise<{
        success: boolean;
        error: string;
        processed?: undefined;
    } | {
        error?: undefined;
        success: boolean;
        processed: "complete" | "fail" | "ignore" | "retry";
    }>;
    private checkAndProceed;
}
export {};
