import { EnrollmentService } from '../services/enrollment.service';
import { EnrollmentProducer } from '../queue/enrollment.producer';
import { EnrollVehiclesRequestDto } from '../dto/enroll.dto';
export declare class EnrollmentController {
    private enrollmentService;
    private enrollmentProducer;
    private readonly logger;
    constructor(enrollmentService: EnrollmentService, enrollmentProducer: EnrollmentProducer);
    enrollVehicles(dto: EnrollVehiclesRequestDto): Promise<{
        success: boolean;
        results: {
            vin: string;
            enrollmentId: string;
            success: boolean;
            error: string;
        }[];
    }>;
    getEnrollment(vin: string): Promise<{
        success: boolean;
        error: string;
        enrollment?: undefined;
    } | {
        error?: undefined;
        success: boolean;
        enrollment: {
            id: string;
            vin: string;
            brand: string;
            state: import("node_modules/.prisma/client").$Enums.EnrollmentState;
            enrolledProducts: string[];
            requestId: string;
            createdAt: Date;
            updatedAt: Date;
            callbacks: {
                productId: string;
                status: string;
                errorCode: string;
                receivedAt: Date;
            }[];
        };
    }>;
    listEnrollments(): Promise<{
        success: boolean;
        count: number;
        enrollments: {
            id: string;
            vin: string;
            brand: string;
            state: import("node_modules/.prisma/client").$Enums.EnrollmentState;
            retryCount: number;
            createdAt: Date;
            updatedAt: Date;
        }[];
    }>;
}
