import { StepConfig } from '../types';

/**
 * DAG Engine for managing step dependencies
 */
export class DAGEngine {
  /**
   * Get execution order using topological sort (Kahn's algorithm)
   */
  getExecutionOrder(steps: StepConfig[]): StepConfig[] {
    const stepMap = new Map<string, StepConfig>();
    const inDegree = new Map<string, number>();
    const adjacencyList = new Map<string, string[]>();

    for (const step of steps) {
      stepMap.set(step.id, step);
      inDegree.set(step.id, 0);
      adjacencyList.set(step.id, []);
    }

    for (const step of steps) {
      for (const dep of step.dependencies) {
        if (stepMap.has(dep)) {
          adjacencyList.get(dep)!.push(step.id);
          inDegree.set(step.id, (inDegree.get(step.id) || 0) + 1);
        }
      }
    }

    const queue: string[] = [];
    const result: StepConfig[] = [];

    for (const [stepId, degree] of inDegree) {
      if (degree === 0) {
        queue.push(stepId);
      }
    }

    while (queue.length > 0) {
      const current = queue.shift()!;
      const step = stepMap.get(current)!;
      result.push(step);

      for (const dependent of adjacencyList.get(current)!) {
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

  /**
   * Get steps that are ready to execute (all dependencies completed)
   */
  getReadySteps(steps: StepConfig[], completedSteps: string[]): StepConfig[] {
    const completedSet = new Set(completedSteps);

    return steps.filter((step) => {
      if (completedSteps.includes(step.id)) {
        return false;
      }
      return step.dependencies.every((dep) => completedSet.has(dep));
    });
  }

  /**
   * Get entry steps (no dependencies)
   */
  getEntrySteps(steps: StepConfig[]): StepConfig[] {
    return steps.filter((step) => step.dependencies.length === 0);
  }

  /**
   * Validate DAG structure
   */
  validateDAG(steps: StepConfig[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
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

    // Check for cycles
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (stepId: string): boolean => {
      visited.add(stepId);
      recursionStack.add(stepId);

      const step = steps.find((s) => s.id === stepId);
      if (step) {
        for (const dep of step.dependencies) {
          if (!visited.has(dep)) {
            if (hasCycle(dep)) return true;
          } else if (recursionStack.has(dep)) {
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