import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { QueueModule } from './queue/queue.module';
import { EnrollmentController } from './controllers/enrollment.controller';
import { WebhookController } from './controllers/webhook.controller';
import { EnrollmentService } from './services/enrollment.service';
import { BatchProcessorService } from './services/batch-processor.service';
import { MarutiClient, BrandClientFactory, MARUTI_CONFIG } from './dag';

@Module({
  imports: [ConfigModule, QueueModule],
  controllers: [EnrollmentController, WebhookController],
  providers: [
    // Factory
    BrandClientFactory,
    // Create Maruti client from config
    {
      provide: 'BRAND_CLIENTS',
      useFactory: (factory: BrandClientFactory) => {
        const marutiClient = factory.create(MARUTI_CONFIG);
        return new Map([[marutiClient.brand, marutiClient]]);
      },
      inject: [BrandClientFactory],
    },
    MarutiClient,
    EnrollmentService,
    BatchProcessorService,
  ],
  exports: ['BRAND_CLIENTS'],
})
export class AppModule {}