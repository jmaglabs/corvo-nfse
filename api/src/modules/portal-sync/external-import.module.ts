import { Module } from '@nestjs/common';
import { CompanyModule } from '@/modules/company/company.module';
import { IPortalSyncRepository } from './domain/portal-sync.repository';
import { TypeOrmPortalSyncRepository } from './infra/typeorm-portal-sync.repository';
import { ExternalImportService } from './application/external-import.service';
import { ExternalImportController } from './http/external-import.controller';

/** The settings of the import of notes issued outside Corvo (the API side; the worker does the reading). */
@Module({
  imports: [CompanyModule],
  controllers: [ExternalImportController],
  providers: [
    { provide: IPortalSyncRepository, useClass: TypeOrmPortalSyncRepository },
    ExternalImportService,
  ],
})
export class ExternalImportModule {}
