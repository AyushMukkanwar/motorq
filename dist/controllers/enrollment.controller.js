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
var EnrollmentController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.EnrollmentController = void 0;
const common_1 = require("@nestjs/common");
const enrollment_service_1 = require("../services/enrollment.service");
const enrollment_producer_1 = require("../queue/enrollment.producer");
const enroll_dto_1 = require("../dto/enroll.dto");
let EnrollmentController = EnrollmentController_1 = class EnrollmentController {
    constructor(enrollmentService, enrollmentProducer) {
        this.enrollmentService = enrollmentService;
        this.enrollmentProducer = enrollmentProducer;
        this.logger = new common_1.Logger(EnrollmentController_1.name);
    }
    async enrollVehicles(dto) {
        this.logger.log(`Received enrollment request for ${dto.vehicles.length} vehicles`);
        const results = await this.enrollmentService.enrollVehicles(dto.vehicles);
        const hasSuccessful = results.some((r) => r.success && r.enrollmentId);
        if (hasSuccessful) {
            await this.enrollmentProducer.enqueue({
                brand: 'maruti',
                stepId: 'validate_vin',
            });
        }
        return {
            success: true,
            results: results.map((r, i) => ({
                vin: dto.vehicles[i].vin,
                enrollmentId: r.enrollmentId,
                success: r.success,
                error: r.error,
            })),
        };
    }
    async getEnrollment(vin) {
        const enrollment = await this.enrollmentService.getEnrollmentByVin(vin);
        if (!enrollment) {
            return {
                success: false,
                error: 'Enrollment not found',
            };
        }
        const callbacks = await this.enrollmentService.getCallbacks(enrollment.id);
        return {
            success: true,
            enrollment: {
                id: enrollment.id,
                vin: enrollment.vin,
                brand: enrollment.brand,
                state: enrollment.state,
                enrolledProducts: enrollment.enrolledProducts,
                requestId: enrollment.requestId,
                createdAt: enrollment.createdAt,
                updatedAt: enrollment.updatedAt,
                callbacks: callbacks.map((c) => ({
                    productId: c.productId,
                    status: c.status,
                    errorCode: c.errorCode,
                    receivedAt: c.receivedAt,
                })),
            },
        };
    }
    async listEnrollments() {
        const enrollments = await this.enrollmentService.getIncompleteEnrollments();
        return {
            success: true,
            count: enrollments.length,
            enrollments: enrollments.map((e) => ({
                id: e.id,
                vin: e.vin,
                brand: e.brand,
                state: e.state,
                retryCount: e.retryCount,
                createdAt: e.createdAt,
                updatedAt: e.updatedAt,
            })),
        };
    }
};
exports.EnrollmentController = EnrollmentController;
__decorate([
    (0, common_1.Post)(),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [enroll_dto_1.EnrollVehiclesRequestDto]),
    __metadata("design:returntype", Promise)
], EnrollmentController.prototype, "enrollVehicles", null);
__decorate([
    (0, common_1.Get)(':vin'),
    __param(0, (0, common_1.Param)('vin')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], EnrollmentController.prototype, "getEnrollment", null);
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], EnrollmentController.prototype, "listEnrollments", null);
exports.EnrollmentController = EnrollmentController = EnrollmentController_1 = __decorate([
    (0, common_1.Controller)('enrollments'),
    __metadata("design:paramtypes", [enrollment_service_1.EnrollmentService, enrollment_producer_1.EnrollmentProducer])
], EnrollmentController);
//# sourceMappingURL=enrollment.controller.js.map