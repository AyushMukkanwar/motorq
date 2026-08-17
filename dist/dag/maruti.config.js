"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARUTI_CONFIG = void 0;
exports.MARUTI_CONFIG = {
    brand: 'maruti',
    api: {
        baseUrl: process.env.MARUTI_API_URL || 'https://api.maruti-suzuki.com',
        auth: {
            type: 'api_key',
            header: 'X-Maruti-API-Key',
            key: process.env.MARUTI_API_KEY || '',
        },
        timeout: '30s',
    },
    steps: [
        {
            id: 'validate_vin',
            name: 'Validate VIN',
            type: 'sync',
            dependencies: [],
            rateLimit: {
                requestsPerSecond: 5,
                batchSize: 50,
            },
            endpoint: '/v1/vehicles/validate',
            method: 'POST',
            retryable: true,
        },
        {
            id: 'get_products',
            name: 'Get Supported Products',
            type: 'sync',
            dependencies: ['validate_vin'],
            rateLimit: {
                requestsPerSecond: 10,
                batchSize: 1,
            },
            endpoint: '/v1/vehicles/products',
            method: 'GET',
            retryable: true,
        },
        {
            id: 'submit_enrollment',
            name: 'Submit Enrollment',
            type: 'async',
            dependencies: ['get_products'],
            rateLimit: {
                requestsPerSecond: 10,
                batchSize: 1,
            },
            endpoint: '/v1/enrollment/submit',
            method: 'POST',
            retryable: true,
        },
    ],
    callback: {
        timeout: '24h',
        maxRetries: 3,
    },
};
//# sourceMappingURL=maruti.config.js.map