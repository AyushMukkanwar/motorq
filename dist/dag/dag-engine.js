"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAGEngine = void 0;
class DAGEngine {
    getExecutionOrder(steps) {
        const stepMap = new Map();
        const inDegree = new Map();
        const adjacencyList = new Map();
        for (const step of steps) {
            stepMap.set(step.id, step);
            inDegree.set(step.id, 0);
            adjacencyList.set(step.id, []);
        }
        for (const step of steps) {
            for (const dep of step.dependencies) {
                if (stepMap.has(dep)) {
                    adjacencyList.get(dep).push(step.id);
                    inDegree.set(step.id, (inDegree.get(step.id) || 0) + 1);
                }
            }
        }
        const queue = [];
        const result = [];
        for (const [stepId, degree] of inDegree) {
            if (degree === 0) {
                queue.push(stepId);
            }
        }
        while (queue.length > 0) {
            const current = queue.shift();
            const step = stepMap.get(current);
            result.push(step);
            for (const dependent of adjacencyList.get(current)) {
                const newDegree = (inDegree.get(dependent) || 0) - 1;
                inDegree.set(dependent, newDegree);
                if (newDegree === 0) {
                    queue.push(dependent);
                }
            }
        }
        if (result.length !== steps.length) {
            throw new Error('DAG contains a cycle');
        }
        return result;
    }
    getReadySteps(steps, completedSteps) {
        const completedSet = new Set(completedSteps);
        return steps.filter((step) => {
            if (completedSteps.includes(step.id)) {
                return false;
            }
            return step.dependencies.every((dep) => completedSet.has(dep));
        });
    }
    getEntrySteps(steps) {
        return steps.filter((step) => step.dependencies.length === 0);
    }
    validateDAG(steps) {
        const errors = [];
        const stepIds = new Set(steps.map((s) => s.id));
        for (const step of steps) {
            if (step.dependencies.includes(step.id)) {
                errors.push(`Step "${step.id}" depends on itself`);
            }
            for (const dep of step.dependencies) {
                if (!stepIds.has(dep)) {
                    errors.push(`Step "${step.id}" depends on non-existent step "${dep}"`);
                }
            }
        }
        const visited = new Set();
        const recursionStack = new Set();
        const hasCycle = (stepId) => {
            visited.add(stepId);
            recursionStack.add(stepId);
            const step = steps.find((s) => s.id === stepId);
            if (step) {
                for (const dep of step.dependencies) {
                    if (!visited.has(dep)) {
                        if (hasCycle(dep))
                            return true;
                    }
                    else if (recursionStack.has(dep)) {
                        return true;
                    }
                }
            }
            recursionStack.delete(stepId);
            return false;
        };
        for (const step of steps) {
            if (!visited.has(step.id)) {
                if (hasCycle(step.id)) {
                    errors.push('DAG contains a cycle');
                    break;
                }
            }
        }
        return {
            valid: errors.length === 0,
            errors,
        };
    }
}
exports.DAGEngine = DAGEngine;
//# sourceMappingURL=dag-engine.js.map