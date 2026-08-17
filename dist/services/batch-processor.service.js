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
var BatchProcessorService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BatchProcessorService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const enrollment_service_1 = require("./enrollment.service");
let BatchProcessorService = BatchProcessorService_1 = class BatchProcessorService {
    constructor(brandClients, enrollmentService) {
        this.brandClients = brandClients;
        this.enrollmentService = enrollmentService;
        this.logger = new common_1.Logger(BatchProcessorService_1.name);
        this.prisma = new client_1.PrismaClient();
    }
    getBrandClient(brand) {
        return this.brandClients.get(brand);
    }
    async processStep(brand, stepId, enrollmentIds) {
        const brandClient = this.getBrandClient(brand);
        if (!brandClient) {
            this.logger.error(`No brand client for: ${brand}`);
            return { success: false, results: new Map() };
        }
        const enrollments = await Promise.all(enrollmentIds.map(async (id) => {
            const enrollment = await this.prisma.enrollment.findUnique({
                where: { id },
            });
            return {
                enrollmentId: id,
                vin: enrollment?.vin || '',
                stepData: enrollment?.stepData || {},
                enrolledProducts: enrollment?.enrolledProducts || [],
                requestId: enrollment?.requestId || '',
            };
        }));
        const result = await brandClient.executeStep(stepId, enrollments);
        return {
            success: result.success,
            results: result.results,
        };
    }
    async getNextSteps(brand, enrollmentId) {
        const brandClient = this.getBrandClient(brand);
        if (!brandClient)
            return [];
        const enrollment = await this.prisma.enrollment.findUnique({
            where: { id: enrollmentId },
        });
        if (!enrollment)
            return [];
        const completedSteps = this.getCompletedSteps(enrollment.state, brandClient);
        const nextSteps = brandClient.getNextSteps(completedSteps);
        return nextSteps.map((s) => s.id);
    }
    getCompletedSteps(state, brandClient) {
        const stateToStep = {
            validating_vin: 'validate_vin',
            getting_products: 'get_products',
            submitting_enrollment: 'submit_enrollment',
            awaiting_callback: 'submit_enrollment',
            creating_record: 'create_record',
            notifying: 'notify',
        };
        return stateToStep[state] ? [stateToStep[state]] : [];
    }
    async updateEnrollment(enrollmentId, stepId, stepResult) {
        const enrollment = await this.prisma.enrollment.findUnique({
            where: { id: enrollmentId },
        });
        if (!enrollment)
            throw new Error('Enrollment not found');
        const brandClient = this.getBrandClient(enrollment.brand);
        if (!brandClient)
            throw new Error(`No brand client for: ${enrollment.brand}`);
        const stepData = enrollment.stepData || {};
        let nextState;
        let enrolledProducts = enrollment.enrolledProducts;
        if (stepResult.success) {
            if (stepId === 'get_products' && stepResult.data) {
                const data = stepResult.data;
                stepData.supportedProducts = data.products || [];
                enrolledProducts = data.products || [];
            }
            if (stepId === 'validate_vin') {
                stepData.validated = true;
            }
            const completedSteps = this.getCompletedSteps(enrollment.state, brandClient);
            const nextSteps = brandClient.getNextSteps([...completedSteps, stepId]);
            if (nextSteps.length === 0) {
                nextState = client_1.EnrollmentState.completed;
            }
            else {
                nextState = brandClient.stepToState(nextSteps[0].id);
            }
        }
        else {
            nextState = client_1.EnrollmentState.failed;
            stepData.error = stepResult.error;
        }
        await this.prisma.enrollment.update({
            where: { id: enrollmentId },
            data: {
                state: nextState,
                stepData: stepData,
                enrolledProducts,
            },
        });
        return nextState;
    }
};
exports.BatchProcessorService = BatchProcessorService;
exports.BatchProcessorService = BatchProcessorService = BatchProcessorService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)('BRAND_CLIENTS')),
    __metadata("design:paramtypes", [Map, enrollment_service_1.EnrollmentService])
], BatchProcessorService);
//# sourceMappingURL=batch-processor.service.js.map