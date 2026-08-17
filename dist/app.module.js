"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_module_1 = require("./config/config.module");
const queue_module_1 = require("./queue/queue.module");
const enrollment_controller_1 = require("./controllers/enrollment.controller");
const webhook_controller_1 = require("./controllers/webhook.controller");
const enrollment_service_1 = require("./services/enrollment.service");
const batch_processor_service_1 = require("./services/batch-processor.service");
const dag_1 = require("./dag");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [config_module_1.ConfigModule, queue_module_1.QueueModule],
        controllers: [enrollment_controller_1.EnrollmentController, webhook_controller_1.WebhookController],
        providers: [
            dag_1.BrandClientFactory,
            {
                provide: 'BRAND_CLIENTS',
                useFactory: (factory) => {
                    const marutiClient = factory.create(dag_1.MARUTI_CONFIG);
                    return new Map([[marutiClient.brand, marutiClient]]);
                },
                inject: [dag_1.BrandClientFactory],
            },
            dag_1.MarutiClient,
            enrollment_service_1.EnrollmentService,
            batch_processor_service_1.BatchProcessorService,
        ],
        exports: ['BRAND_CLIENTS'],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map