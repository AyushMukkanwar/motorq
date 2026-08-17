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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MarutiClient = void 0;
const common_1 = require("@nestjs/common");
const axios_1 = __importDefault(require("axios"));
const maruti_config_1 = require("../config/maruti.config");
let MarutiClient = class MarutiClient {
    constructor() {
        this.client = axios_1.default.create({
            baseURL: maruti_config_1.MARUTI_CONFIG.api.baseUrl,
            timeout: 30000,
            headers: {
                [maruti_config_1.MARUTI_CONFIG.api.auth.header]: maruti_config_1.MARUTI_CONFIG.api.auth.key,
                'Content-Type': 'application/json',
            },
        });
    }
    async validateVinBatch(vins) {
        try {
            const response = await this.client.post('/v1/vehicles/validate', { vims: vins });
            return {
                success: true,
                data: response.data,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error.message,
                errorCode: error.response?.status?.toString(),
            };
        }
    }
    async getSupportedProducts(vin) {
        try {
            const response = await this.client.get(`/v1/vehicles/products`, { params: { vin } });
            return {
                success: true,
                data: response.data,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error.message,
                errorCode: error.response?.status?.toString(),
            };
        }
    }
    async submitEnrollment(requestId, vin, products) {
        try {
            const response = await this.client.post('/v1/enrollment/submit', {
                requestId,
                vin,
                productIds: products,
            });
            return {
                success: true,
                data: response.data,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error.message,
                errorCode: error.response?.status?.toString(),
            };
        }
    }
    parseCallback(payload) {
        if (!payload.requestId || !payload.productId || !payload.vin) {
            return null;
        }
        return {
            requestId: payload.requestId,
            productId: payload.productId,
            vin: payload.vin,
            status: payload.status || 'unknown',
            errorCode: payload.errorCode,
        };
    }
    handleCallbackErrorCode(errorCode) {
        switch (errorCode) {
            case '6100':
                return {
                    action: 'retry',
                    message: 'Still processing, wait for next callback',
                };
            case '6700':
                return {
                    action: 'complete',
                    message: 'Successfully enrolled',
                };
            case '6800':
                return {
                    action: 'ignore',
                    message: 'Duplicate request, already enrolled',
                };
            default:
                return {
                    action: 'fail',
                    message: `Unknown error code: ${errorCode}`,
                };
        }
    }
};
exports.MarutiClient = MarutiClient;
exports.MarutiClient = MarutiClient = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], MarutiClient);
//# sourceMappingURL=maruti.client.js.map