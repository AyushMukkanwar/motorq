import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaClient } from '@prisma/client';

export interface EnqueueOptions {
  brand: string;
  stepId: string;
}

@Injectable()
export class EnrollmentProducer {
  private readonly logger = new Logger(EnrollmentProducer.name);
  private prisma: PrismaClient;

  constructor(
    @InjectQueue('enrollment') private enrollmentQueue: Queue,
  ) {
    this.prisma = new PrismaClient();
  }

  /**
   * Enqueue a step for processing
   * Worker will process ALL enrollments in that state
   */
  async enqueue(options: EnqueueOptions): Promise<string> {
    const { brand, stepId } = options;
    const jobName = `${brand}:${stepId}`;

    this.logger.log(`Enqueuing job: ${jobName}`);

    const job = await this.enrollmentQueue.add(jobName, {
      brand,
      stepId,
    });

    return job.id || '';
  }

  /**
   * Enqueue a step with a unique job ID (prevents duplicates)
   */
  async enqueueUnique(key: string, options: EnqueueOptions): Promise<string> {
    const { brand, stepId } = options;
    const jobName = `${brand}:${stepId}`;

    this.logger.log(`Enqueuing unique job: ${jobName} (key: ${key})`);

    const job = await this.enrollmentQueue.add(jobName, {
      brand,
      stepId,
    }, {
      jobId: key,
    });

    return job.id || '';
  }

  /**
   * Check if there are any pending jobs (simplified check)
   */
  async hasPendingJob(brand: string, stepId: string): Promise<boolean> {
    // Check if there are any waiting or active jobs
    const count = await this.enrollmentQueue.count();
    // For a more specific check, we'd need to search by job data
    // For now, just check if queue has any pending work
    return count > 0;
  }

  /**
   * Enqueue all incomplete enrollments (for startup recovery)
   */
  async enqueueIncomplete(): Promise<number> {
    const incompleteEnrollments = await this.prisma.enrollment.findMany({
      where: {
        state: {
          in: [
            'validating_vin',
            'getting_products',
            'submitting_enrollment',
            'awaiting_callback',
            'creating_record',
            'notifying',
          ],
        },
      },
    });

    const stateToStep: Record<string, string> = {
      validating_vin: 'validate_vin',
      getting_products: 'get_products',
      submitting_enrollment: 'submit_enrollment',
      awaiting_callback: 'submit_enrollment',
      creating_record: 'create_record',
      notifying: 'notify',
    };

    // Group by step
    const stepsToProcess = new Set<string>();
    for (const enrollment of incompleteEnrollments) {
      const stepId = stateToStep[enrollment.state];
      if (stepId) {
        stepsToProcess.add(`${enrollment.brand}:${stepId}`);
      }
    }

    // Enqueue unique steps (one job per step, worker processes all enrollments)
    for (const stepKey of stepsToProcess) {
      const [brand, stepId] = stepKey.split(':');
      await this.enqueue({ brand, stepId });
    }

    this.logger.log(`Enqueued ${stepsToProcess.size} steps for ${incompleteEnrollments.length} incomplete enrollments`);
    return stepsToProcess.size;
  }

  /**
   * Get queue statistics
   */
  async getQueueStats() {
    const counts = await this.enrollmentQueue.getJobCounts();
    return {
      waiting: counts.waiting,
      active: counts.active,
      completed: counts.completed,
      failed: counts.failed,
      delayed: counts.delayed,
    };
  }
}