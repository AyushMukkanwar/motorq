import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EnrollmentProcessor } from './enrollment.processor';
import { EnrollmentProducer } from './enrollment.producer';

@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    }),
    BullModule.registerQueue({
      name: 'enrollment',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    }),
  ],
  providers: [EnrollmentProcessor, EnrollmentProducer],
  exports: [BullModule, EnrollmentProducer],
})
export class QueueModule {}