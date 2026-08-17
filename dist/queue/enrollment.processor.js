"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var EnrollmentProcessor_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.EnrollmentProcessor = void 0;
const bullmq_1 = require("@nestjs/bullmq");
const common_1 = require("@nestjs/common");
const bullmq_2 = require("bullmq");
const client_1 = require("@prisma/client");
const dag_engine_1 = require("../dag/dag-engine");
const enrollment_service_1 = require("../services/enrollment.service");
let EnrollmentProcessor = EnrollmentProcessor_1 = class EnrollmentProcessor extends bullmq_1.WorkerHost {
    constructor(brandClients, enrollmentService) {
        super();
        this.brandClients = brandClients;
        this.enrollmentService = enrollmentService;
        this.logger = new common_1.Logger(EnrollmentProcessor_1.name);
        this.prisma = new client_1.PrismaClient();
        this.dagEngine = new dag_engine_1.DAGEngine();
    }
    getBrandClient(brand) {
        return this.brandClients.get(brand);
    }
    async process(job) {
        const { brand, stepId } = job.data;
        this.logger.log(`Processing step: ${brand}:${stepId}`);
        const brandClient = this.getBrandClient(brand);
        if (!brandClient) {
            throw new Error(`No brand client for: ${brand}`);
        }
        try {
            const state = brandClient.stepToState(stepId);
            const enrollments = await this.prisma.enrollment.findMany({
                where: { brand, state },
            });
            if (enrollments.length === 0) {
                return { success: true, message: 'No enrollments to process' };
            }
            const contexts = enrollments.map((e) => ({
                enrollmentId: e.id,
                vin: e.vin,
                stepData: e.stepData,
                enrolledProducts: e.enrolledProducts,
                requestId: e.requestId,
            }));
            const result = await brandClient.executeStep(stepId, contexts);
            for (const enrollment of enrollments) {
                const stepResult = result.results.get(enrollment.id);
                await this.updateEnrollment(enrollment, stepId, stepResult, brandClient);
            }
            return result;
        }
        catch (error) {
            const err = error;
            this.logger.error(`Error processing ${brand}:${stepId}: ${err.message}`);
            throw error;
        }
    }
    async updateEnrollment(enrollment, stepId, stepResult, brandClient) {
        const stepData = enrollment.stepData || {};
        let nextState;
        let enrolledProducts = enrollment.enrolledProducts;
        if (stepResult?.success) {
            if (stepId === 'get_products' && stepResult.data) {
                const data = stepResult.data;
                stepData.supportedProducts = data.products || [];
                enrolledProducts = data.products || [];
            }
            const completedSteps = this.getCompletedSteps(enrollment.state);
            const nextSteps = brandClient.getNextSteps([...completedSteps, stepId]);
            if (nextSteps.length === 0) {
                nextState = client_1.EnrollmentState.completed;
            }
            else {
                nextState = brandClient.stepToState(nextSteps[0].id);
            }
            if (nextSteps[0]?.type === 'async') {
                brandClient.startCallbackTimeout(enrollment.id, async () => {
                    this.logger.warn(`Callback timeout for enrollment ${enrollment.id}`);
                    await this.prisma.enrollment.update({
                        where: { id: enrollment.id },
                        data: {
                            state: client_1.EnrollmentState.failed,
                            stepData: { ...stepData, error: 'Callback timeout' },
                        },
                    });
                });
            }
        }
        else {
            nextState = client_1.EnrollmentState.failed;
            stepData.error = stepResult?.error;
        }
        await this.prisma.enrollment.update({
            where: { id: enrollment.id },
            data: {
                state: nextState,
                stepData: stepData,
                enrolledProducts,
            },
        });
        if (stepResult?.success) {
            const nextSteps = brandClient.getNextSteps([stepId]);
            for (const nextStep of nextSteps) {
                await this.enqueueStep(enrollment.brand, enrollment.id, nextStep.id);
            }
        }
    }
    getCompletedSteps(state) {
        const stateToStep = {
            validating_vin: 'validate_vin',
            getting_products: 'get_products',
            submitting_enrollment: 'submit_enrollment',
            awaiting_callback: 'submit_enrollment',
        };
        return stateToStep[state] ? [stateToStep[state]] : [];
    }
    async enqueueStep(brand, _enrollmentId, stepId) {
        const { EnrollmentProducer } = await Promise.resolve().then(() => __importStar(require('./enrollment.producer')));
        const producer = new EnrollmentProducer({});
        await producer.enqueue({ brand, stepId });
    }
    onCompleted(job) {
        this.logger.log(`Job ${job.id} completed`);
    }
    onFailed(job, error) {
        this.logger.error(`Job ${job.id} failed: ${error.message}`);
    }
};
exports.EnrollmentProcessor = EnrollmentProcessor;
__decorate([
    (0, bullmq_1.OnWorkerEvent)('completed'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bullmq_2.Job]),
    __metadata("design:returntype", void 0)
], EnrollmentProcessor.prototype, "onCompleted", null);
__decorate([
    (0, bullmq_1.OnWorkerEvent)('failed'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bullmq_2.Job, Error]),
    __metadata("design:returntype", void 0)
], EnrollmentProcessor.prototype, "onFailed", null);
exports.EnrollmentProcessor = EnrollmentProcessor = EnrollmentProcessor_1 = __decorate([
    (0, bullmq_1.Processor)('enrollment'),
    __param(0, (0, common_1.Inject)('BRAND_CLIENTS')),
    __metadata("design:paramtypes", [Map, enrollment_service_1.EnrollmentService])
], EnrollmentProcessor);
//# sourceMappingURL=enrollment.processor.js.map