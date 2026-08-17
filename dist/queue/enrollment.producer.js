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
var EnrollmentProducer_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.EnrollmentProducer = void 0;
const common_1 = require("@nestjs/common");
const bullmq_1 = require("@nestjs/bullmq");
const bullmq_2 = require("bullmq");
const client_1 = require("@prisma/client");
let EnrollmentProducer = EnrollmentProducer_1 = class EnrollmentProducer {
    constructor(enrollmentQueue) {
        this.enrollmentQueue = enrollmentQueue;
        this.logger = new common_1.Logger(EnrollmentProducer_1.name);
        this.prisma = new client_1.PrismaClient();
    }
    async enqueue(options) {
        const { brand, stepId } = options;
        const jobName = `${brand}:${stepId}`;
        this.logger.log(`Enqueuing job: ${jobName}`);
        const job = await this.enrollmentQueue.add(jobName, {
            brand,
            stepId,
        });
        return job.id || '';
    }
    async enqueueUnique(key, options) {
        const { brand, stepId } = options;
        const jobName = `${brand}:${stepId}`;
        this.logger.log(`Enqueuing unique job: ${jobName} (key: ${key})`);
        const job = await this.enrollmentQueue.add(jobName, {
            brand,
            stepId,
        }, {
            jobId: key,
        });
        return job.id || '';
    }
    async hasPendingJob(brand, stepId) {
        const count = await this.enrollmentQueue.count();
        return count > 0;
    }
    async enqueueIncomplete() {
        const incompleteEnrollments = await this.prisma.enrollment.findMany({
            where: {
                state: {
                    in: [
                        'validating_vin',
                        'getting_products',
                        'submitting_enrollment',
                        'awaiting_callback',
                        'creating_record',
                        'notifying',
                    ],
                },
            },
        });
        const stateToStep = {
            validating_vin: 'validate_vin',
            getting_products: 'get_products',
            submitting_enrollment: 'submit_enrollment',
            awaiting_callback: 'submit_enrollment',
            creating_record: 'create_record',
            notifying: 'notify',
        };
        const stepsToProcess = new Set();
        for (const enrollment of incompleteEnrollments) {
            const stepId = stateToStep[enrollment.state];
            if (stepId) {
                stepsToProcess.add(`${enrollment.brand}:${stepId}`);
            }
        }
        for (const stepKey of stepsToProcess) {
            const [brand, stepId] = stepKey.split(':');
            await this.enqueue({ brand, stepId });
        }
        this.logger.log(`Enqueued ${stepsToProcess.size} steps for ${incompleteEnrollments.length} incomplete enrollments`);
        return stepsToProcess.size;
    }
    async getQueueStats() {
        const counts = await this.enrollmentQueue.getJobCounts();
        return {
            waiting: counts.waiting,
            active: counts.active,
            completed: counts.completed,
            failed: counts.failed,
            delayed: counts.delayed,
        };
    }
};
exports.EnrollmentProducer = EnrollmentProducer;
exports.EnrollmentProducer = EnrollmentProducer = EnrollmentProducer_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, bullmq_1.InjectQueue)('enrollment')),
    __metadata("design:paramtypes", [bullmq_2.Queue])
], EnrollmentProducer);
//# sourceMappingURL=enrollment.producer.js.map