import { EnrollmentState } from '@prisma/client';
import { BrandClient } from '../types';
export interface EnrollVehicleInput {
    vin: string;
    brand?: string;
    userId?: string;
}
export interface EnrollmentResult {
    success: boolean;
    enrollmentId?: string;
    error?: string;
}
export declare class EnrollmentService {
    private brandClients;
    private readonly logger;
    private prisma;
    constructor(brandClients: Map<string, BrandClient>);
    private getBrandClient;
    enrollVehicles(inputs: EnrollVehicleInput[]): Promise<EnrollmentResult[]>;
    enrollSingleVehicle(input: EnrollVehicleInput): Promise<EnrollmentResult>;
    private createEnrollment;
    private resumeEnrollment;
    getEnrollment(id: string): Promise<{
        id: string;
        vin: string;
        requestId: string;
        brand: string;
        state: import("@prisma/client").$Enums.EnrollmentState;
        stepData: import("node_modules/@prisma/client/runtime/client").JsonValue;
        enrolledProducts: string[];
        errorInfo: import("node_modules/@prisma/client/runtime/client").JsonValue | null;
        retryCount: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    getEnrollmentByVin(vin: string): Promise<{
        id: string;
        vin: string;
        requestId: string;
        brand: string;
        state: import("@prisma/client").$Enums.EnrollmentState;
        stepData: import("node_modules/@prisma/client/runtime/client").JsonValue;
        enrolledProducts: string[];
        errorInfo: import("node_modules/@prisma/client/runtime/client").JsonValue | null;
        retryCount: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    updateState(id: string, state: EnrollmentState, stepData?: object, enrolledProducts?: string[], errorInfo?: object): Promise<{
        id: string;
        vin: string;
        requestId: string;
        brand: string;
        state: import("@prisma/client").$Enums.EnrollmentState;
        stepData: import("node_modules/@prisma/client/runtime/client").JsonValue;
        enrolledProducts: string[];
        errorInfo: import("node_modules/@prisma/client/runtime/client").JsonValue | null;
        retryCount: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    getIncompleteEnrollments(): Promise<{
        id: string;
        vin: string;
        requestId: string;
        brand: string;
        state: import("@prisma/client").$Enums.EnrollmentState;
        stepData: import("node_modules/@prisma/client/runtime/client").JsonValue;
        enrolledProducts: string[];
        errorInfo: import("node_modules/@prisma/client/runtime/client").JsonValue | null;
        retryCount: number;
        createdAt: Date;
        updatedAt: Date;
    }[]>;
    addCallback(data: {
        enrollmentId: string;
        requestId: string;
        productId: string;
        vin: string;
        status: string;
        errorCode?: string;
    }): Promise<void>;
    getCallbacks(enrollmentId: string): Promise<{
        id: string;
        enrollmentId: string;
        requestId: string;
        productId: string;
        vin: string;
        status: string;
        errorCode: string | null;
        receivedAt: Date;
    }[]>;
    checkAllProductsEnrolled(enrollmentId: string): Promise<boolean>;
}
