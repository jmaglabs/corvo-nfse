import { Module } from '@nestjs/common';
import { EmailModule } from '@/modules/email/email.module';
import { PlatformSignupsService } from './application/platform-signups.service';
import { PlatformSignupsController } from './http/platform-signups.controller';
import { PlatformAdminCoreModule } from './platform-admin-core.module';

@Module({
  imports: [PlatformAdminCoreModule, EmailModule],
  controllers: [PlatformSignupsController],
  providers: [PlatformSignupsService],
})
export class PlatformSignupsModule {}
