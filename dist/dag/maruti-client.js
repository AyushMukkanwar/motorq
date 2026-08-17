"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BrandClientFactory = exports.MarutiClient = void 0;
const brand_client_1 = require("./brand-client");
class MarutiClient extends brand_client_1.GenericBrandClient {
    constructor(config) {
        const marutiConfig = { ...config, brand: 'maruti' };
        super(marutiConfig);
    }
    buildRequestBody(stepId, enrollment) {
        switch (stepId) {
            case 'validate_vin':
                return { vims: [enrollment.vin] };
            case 'submit_enrollment':
                return {
                    requestId: enrollment.requestId,
                    vin: enrollment.vin,
                    productIds: enrollment.enrolledProducts,
                };
            default:
                return { vin: enrollment.vin };
        }
    }
    buildQueryParams(stepId, enrollment) {
        switch (stepId) {
            case 'get_products':
                return { vin: enrollment.vin };
            default:
                return { vin: enrollment.vin };
        }
    }
    interpretCallbackError(errorCode) {
        switch (errorCode) {
            case '6100':
                return { action: 'retry', message: 'Still processing, wait for next callback' };
            case '6700':
                return { action: 'complete', message: 'Successfully enrolled' };
            case '6800':
                return { action: 'ignore', message: 'Duplicate request, already enrolled' };
            default:
                return { action: 'fail', message: `Unknown error code: ${errorCode}` };
        }
    }
}
exports.MarutiClient = MarutiClient;
class BrandClientFactory {
    create(config) {
        switch (config.brand) {
            case 'maruti':
                return new MarutiClient(config);
            default:
                return new brand_client_1.GenericBrandClient(config);
        }
    }
}
exports.BrandClientFactory = BrandClientFactory;
//# sourceMappingURL=maruti-client.js.map