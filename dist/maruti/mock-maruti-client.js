"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MockMarutiClient = void 0;
const maruti_config_1 = require("./maruti.config");
const brand_client_1 = require("./brand-client");
class MockMarutiClient extends brand_client_1.GenericBrandClient {
    constructor() {
        super(maruti_config_1.MARUTI_CONFIG);
        this.mockDelay = 100;
    }
    async executeStep(stepId, contexts) {
        const step = this.config.steps.find((s) => s.id === stepId);
        if (!step) {
            return {
                success: false,
                results: new Map(),
            };
        }
        console.log(`\n${'='.repeat(60)}`);
        console.log(`STEP: ${stepId.toUpperCase()}`);
        console.log(`${'='.repeat(60)}`);
        console.log(`Processing ${contexts.length} enrollments`);
        console.log(`Rate limit: ${step.rateLimit.requestsPerSecond} req/s, batch size: ${step.rateLimit.batchSize}`);
        if (step.type === 'async') {
            console.log(`Type: ASYNC (waiting for callback)`);
        }
        else if (step.type === 'sync') {
            console.log(`Type: SYNC`);
        }
        console.log('---');
        const results = new Map();
        const batchSize = step.rateLimit.batchSize;
        for (let i = 0; i < contexts.length; i += batchSize) {
            const batch = contexts.slice(i, i + batchSize);
            console.log(`\nBatch ${Math.floor(i / batchSize) + 1}: Processing ${batch.length} enrollments`);
            if (step.rateLimit.requestsPerSecond > 0) {
                const delay = 1000 / step.rateLimit.requestsPerSecond;
                console.log(`  Rate limit: sleeping ${delay.toFixed(0)}ms before API call`);
                await this.sleep(delay);
            }
            for (const ctx of batch) {
                const result = await this.mockApiCall(stepId, ctx);
                results.set(ctx.enrollmentId, result);
            }
            console.log(`  ✓ Batch complete`);
        }
        console.log(`\n${stepId} complete: ${results.size} enrollments processed`);
        return { success: true, results };
    }
    async mockApiCall(stepId, ctx) {
        console.log(`  → ${stepId}(enrollmentId=${ctx.enrollmentId.slice(0, 8)}..., vin=${ctx.vin})`);
        switch (stepId) {
            case 'validate_vin':
                const isValid = ctx.vin.length === 17;
                await this.sleep(this.mockDelay);
                if (isValid) {
                    console.log(`    ✓ VIN ${ctx.vin} is valid`);
                    return { success: true, data: { valid: true } };
                }
                else {
                    console.log(`    ✗ VIN ${ctx.vin} is invalid`);
                    return { success: false, error: 'Invalid VIN format' };
                }
            case 'get_products':
                await this.sleep(this.mockDelay);
                console.log(`    ✓ Fetching products for ${ctx.vin}`);
                return {
                    success: true,
                    data: {
                        products: ['SOTA_NAV_E', 'SOTA_SAFE_E', 'SOTA_DRIVE_E'],
                    },
                };
            case 'submit_enrollment':
                await this.sleep(this.mockDelay);
                const requestId = `REQ_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
                console.log(`    ✓ Submitted for async processing, requestId=${requestId}`);
                return {
                    success: true,
                    data: { requestId, status: 'pending' },
                };
            case 'create_record':
                await this.sleep(this.mockDelay);
                console.log(`    ✓ Vehicle record created`);
                return { success: true };
            case 'notify':
                await this.sleep(this.mockDelay);
                console.log(`    ✓ Notification sent`);
                return { success: true };
            default:
                return { success: false, error: `Unknown step: ${stepId}` };
        }
    }
    sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
    async simulateCallback(enrollmentId, requestId, success = true) {
        console.log(`\n${'='.repeat(60)}`);
        console.log(`CALLBACK RECEIVED`);
        console.log(`${'='.repeat(60)}`);
        console.log(`enrollmentId: ${enrollmentId.slice(0, 8)}...`);
        console.log(`requestId: ${requestId}`);
        console.log(`status: ${success ? 'SUCCESS' : 'FAILED'}`);
        console.log('---');
        console.log(`✓ Callback processed\n`);
        this.cancelCallbackTimeout(enrollmentId);
    }
}
exports.MockMarutiClient = MockMarutiClient;
//# sourceMappingURL=mock-maruti-client.js.map