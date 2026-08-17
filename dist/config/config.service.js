"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigService = void 0;
const common_1 = require("@nestjs/common");
const maruti_config_1 = require("./maruti.config");
let ConfigService = class ConfigService {
    constructor() {
        this.brandClients = new Map();
    }
    registerBrandClient(client) {
        this.brandClients.set(client.brand, client);
    }
    getBrandClient(brand) {
        return this.brandClients.get(brand);
    }
    getStepConfig(brand, stepId) {
        const client = this.getBrandClient(brand);
        return client?.getStepConfig(stepId);
    }
    getAllSteps(brand) {
        const client = this.getBrandClient(brand);
        return client?.getAllSteps() || [];
    }
    getFirstStep(brand) {
        const steps = this.getAllSteps(brand);
        return steps[0];
    }
    getNextStep(brand, currentStepId) {
        const steps = this.getAllSteps(brand);
        const currentIndex = steps.findIndex((s) => s.id === currentStepId);
        if (currentIndex === -1 || currentIndex === steps.length - 1) {
            return undefined;
        }
        return steps[currentIndex + 1];
    }
    getDefaultRateLimit() {
        return maruti_config_1.DEFAULT_CONFIG.rateLimit;
    }
    getRetryConfig() {
        return maruti_config_1.DEFAULT_CONFIG.retry;
    }
};
exports.ConfigService = ConfigService;
exports.ConfigService = ConfigService = __decorate([
    (0, common_1.Injectable)()
], ConfigService);
//# sourceMappingURL=config.service.js.map