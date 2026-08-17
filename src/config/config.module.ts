import { Module, Global } from '@nestjs/common';

// Config module is now primarily handled via dag module
// Brand clients are created from configuration in app.module
@Global()
@Module({
  providers: [],
  exports: [],
})
export class ConfigModule {}