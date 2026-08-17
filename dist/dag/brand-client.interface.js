"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AbstractBrandClient = void 0;
class AbstractBrandClient {
    getStepConfig(stepId) {
        return this.getAllSteps().find((s) => s.id === stepId);
    }
}
exports.AbstractBrandClient = AbstractBrandClient;
//# sourceMappingURL=brand-client.interface.js.map