"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var EnrollmentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.EnrollmentService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const uuid_1 = require("uuid");
const enrollment_state_enum_1 = require("../enums/enrollment-state.enum");
let EnrollmentService = EnrollmentService_1 = class EnrollmentService {
    constructor(brandClients) {
        this.brandClients = brandClients;
        this.logger = new common_1.Logger(EnrollmentService_1.name);
        this.prisma = new client_1.PrismaClient();
    }
    getBrandClient(brand) {
        return this.brandClients.get(brand);
    }
    async enrollVehicles(inputs) {
        const results = [];
        for (const input of inputs) {
            try {
                const result = await this.enrollSingleVehicle(input);
                results.push(result);
            }
            catch (error) {
                const err = error;
                results.push({
                    success: false,
                    error: err.message,
                });
            }
        }
        return results;
    }
    async enrollSingleVehicle(input) {
        const { vin, brand = 'maruti' } = input;
        const brandClient = this.getBrandClient(brand);
        if (!brandClient) {
            return {
                success: false,
                error: `No client found for brand: ${brand}`,
            };
        }
        const existing = await this.prisma.enrollment.findUnique({
            where: { vin },
        });
        if (existing && !(0, enrollment_state_enum_1.isRetryableState)(existing.state)) {
            return {
                success: false,
                enrollmentId: existing.id,
                error: `Vehicle already enrolled with state: ${existing.state}`,
            };
        }
        const entrySteps = brandClient.getEntrySteps();
        if (entrySteps.length === 0) {
            return {
                success: false,
                error: `No entry steps found for brand: ${brand}`,
            };
        }
        const enrollment = existing
            ? await this.resumeEnrollment(existing)
            : await this.createEnrollment(vin, brand, entrySteps[0].id);
        return {
            success: true,
            enrollmentId: enrollment.id,
        };
    }
    async createEnrollment(vin, brand, initialStepId) {
        const requestId = `${brand}-${(0, uuid_1.v4)()}`;
        const brandClient = this.getBrandClient(brand);
        const initialState = brandClient?.stepToState(initialStepId) || 'pending';
        return this.prisma.enrollment.create({
            data: {
                vin,
                requestId,
                brand,
                state: initialState,
                stepData: {},
                enrolledProducts: [],
            },
        });
    }
    async resumeEnrollment(existing) {
        this.logger.log(`Resuming enrollment ${existing.id} for VIN ${existing.vin}`);
        if (existing.state === client_1.EnrollmentState.failed) {
            return this.prisma.enrollment.update({
                where: { id: existing.id },
                data: {
                    retryCount: { increment: 1 },
                },
            });
        }
        return existing;
    }
    async getEnrollment(id) {
        return this.prisma.enrollment.findUnique({
            where: { id },
        });
    }
    async getEnrollmentByVin(vin) {
        return this.prisma.enrollment.findUnique({
            where: { vin },
        });
    }
    async updateState(id, state, stepData, enrolledProducts, errorInfo) {
        const updateData = { state };
        if (stepData !== undefined) {
            updateData.stepData = stepData;
        }
        if (enrolledProducts !== undefined) {
            updateData.enrolledProducts = enrolledProducts;
        }
        if (errorInfo !== undefined) {
            updateData.errorInfo = errorInfo;
        }
        return this.prisma.enrollment.update({
            where: { id },
            data: updateData,
        });
    }
    async getIncompleteEnrollments() {
        return this.prisma.enrollment.findMany({
            where: {
                state: {
                    in: [
                        'pending',
                        'validating_vin',
                        'getting_products',
                        'submitting_enrollment',
                        'awaiting_callback',
                        'failed',
                    ],
                },
                OR: [
                    { state: client_1.EnrollmentState.failed, retryCount: { lt: 3 } },
                    { state: { notIn: [client_1.EnrollmentState.failed, client_1.EnrollmentState.failed_permanent] } },
                ],
            },
        });
    }
    async addCallback(data) {
        await this.prisma.enrollmentCallback.create({
            data,
        });
    }
    async getCallbacks(enrollmentId) {
        return this.prisma.enrollmentCallback.findMany({
            where: { enrollmentId },
        });
    }
    async checkAllProductsEnrolled(enrollmentId) {
        const enrollment = await this.prisma.enrollment.findUnique({
            where: { id: enrollmentId },
            include: { callbacks: true },
        });
        if (!enrollment)
            return false;
        const expectedProducts = enrollment.enrolledProducts || [];
        const enrolledCallbacks = enrollment.callbacks.filter((c) => c.errorCode === '6700');
        return expectedProducts.every((productId) => enrolledCallbacks.some((c) => c.productId === productId));
    }
};
exports.EnrollmentService = EnrollmentService;
exports.EnrollmentService = EnrollmentService = EnrollmentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)('BRAND_CLIENTS')),
    __metadata("design:paramtypes", [Map])
], EnrollmentService);
//# sourceMappingURL=enrollment.service.js.map