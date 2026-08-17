"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RETRYABLE_STATES = exports.TERMINAL_STATES = exports.EnrollmentState = void 0;
exports.isTerminalState = isTerminalState;
exports.isRetryableState = isRetryableState;
const client_1 = require("@prisma/client");
Object.defineProperty(exports, "EnrollmentState", { enumerable: true, get: function () { return client_1.EnrollmentState; } });
exports.TERMINAL_STATES = [
    'completed',
    'failed_permanent',
];
exports.RETRYABLE_STATES = [
    'failed',
    'validating_vin',
    'getting_products',
    'submitting_enrollment',
];
function isTerminalState(state) {
    return exports.TERMINAL_STATES.includes(state);
}
function isRetryableState(state) {
    return exports.RETRYABLE_STATES.includes(state);
}
//# sourceMappingURL=enrollment-state.enum.js.map