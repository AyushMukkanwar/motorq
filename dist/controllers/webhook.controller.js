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
var WebhookController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookController = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const enrollment_service_1 = require("../services/enrollment.service");
const enrollment_producer_1 = require("../queue/enrollment.producer");
let WebhookController = WebhookController_1 = class WebhookController {
    constructor(brandClients, enrollmentService, enrollmentProducer) {
        this.brandClients = brandClients;
        this.enrollmentService = enrollmentService;
        this.enrollmentProducer = enrollmentProducer;
        this.logger = new common_1.Logger(WebhookController_1.name);
        this.prisma = new client_1.PrismaClient();
    }
    async handleMarutiCallback(payload, signature) {
        const brandClient = this.brandClients.get('maruti');
        if (!brandClient) {
            return { success: false, error: 'Maruti client not configured' };
        }
        const webhookSecret = process.env.MARUTI_WEBHOOK_SECRET;
        if (webhookSecret && signature !== webhookSecret) {
            throw new common_1.UnauthorizedException('Invalid webhook signature');
        }
        this.logger.log(`Received callback: requestId=${payload.requestId}, productId=${payload.productId}, vin=${payload.vin}, errorCode=${payload.errorCode}`);
        const callback = brandClient.parseCallback(payload);
        if (!callback) {
            return { success: false, error: 'Invalid callback payload' };
        }
        const enrollment = await this.prisma.enrollment.findUnique({
            where: { requestId: callback.requestId },
            include: { callbacks: true },
        });
        if (!enrollment) {
            return { success: false, error: 'Enrollment not found' };
        }
        brandClient.cancelCallbackTimeout(enrollment.id);
        await this.prisma.enrollmentCallback.create({
            data: {
                enrollmentId: enrollment.id,
                requestId: callback.requestId,
                productId: callback.productId,
                vin: callback.vin,
                status: callback.status,
                errorCode: callback.errorCode,
            },
        });
        const interpretation = brandClient.interpretCallbackError(callback.errorCode || '');
        this.logger.log(`Error code ${callback.errorCode}: ${interpretation.action} - ${interpretation.message}`);
        switch (interpretation.action) {
            case 'complete':
            case 'ignore':
                await this.checkAndProceed(enrollment.id);
                break;
            case 'retry':
                this.logger.log(`Product ${callback.productId} still processing for ${callback.vin}`);
                break;
            case 'fail':
                await this.prisma.enrollment.update({
                    where: { id: enrollment.id },
                    data: {
                        state: client_1.EnrollmentState.failed,
                        stepData: { error: `Callback error: ${callback.errorCode}` },
                    },
                });
                break;
        }
        return { success: true, processed: interpretation.action };
    }
    async checkAndProceed(enrollmentId) {
        const allEnrolled = await this.enrollmentService.checkAllProductsEnrolled(enrollmentId);
        if (!allEnrolled) {
            this.logger.log(`Not all products enrolled yet for ${enrollmentId}`);
            return;
        }
        this.logger.log(`All products enrolled for ${enrollmentId}, creating vehicle record`);
        await this.prisma.enrollment.update({
            where: { id: enrollmentId },
            data: {
                state: client_1.EnrollmentState.creating_record,
            },
        });
        await this.enrollmentProducer.enqueue({
            brand: 'maruti',
            stepId: 'create_record',
        });
    }
};
exports.WebhookController = WebhookController;
__decorate([
    (0, common_1.Post)('maruti'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Headers)('x-maruti-signature')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], WebhookController.prototype, "handleMarutiCallback", null);
exports.WebhookController = WebhookController = WebhookController_1 = __decorate([
    (0, common_1.Controller)('webhooks'),
    __param(0, (0, common_1.Inject)('BRAND_CLIENTS')),
    __metadata("design:paramtypes", [Map, enrollment_service_1.EnrollmentService, enrollment_producer_1.EnrollmentProducer])
], WebhookController);
//# sourceMappingURL=webhook.controller.js.map