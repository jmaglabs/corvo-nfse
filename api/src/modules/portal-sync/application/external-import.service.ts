import { Injectable } from '@nestjs/common';
import { CompanyService } from '@/modules/company/application/company.service';
import { ApplicationError } from '@/shared/errors/application-error';
import type { ExecutionEnvironment } from '@/shared/domain/execution-environment';
import { IPortalSyncRepository } from '../domain/portal-sync.repository';

/** Tries a stored document gets before it is left alone (the same limit the sync uses). */
const MAX_PROCESS_ATTEMPTS = 5;

export interface ExternalImportView {
  /** Only the live environment imports: there are no outside notes in the test one. */
  available: boolean;
  enabled: boolean;
  /** `YYYY-MM-DD`. */
  from: string | null;
  /** The company has a certificate that can read the portal. */
  certificateReady: boolean;
  lastRunAt: string | null;
  lastError: string | null;
  imported: number;
  /** Documents of the portal still waiting to be looked at. */
  pending: number;
}

/** Brasília is UTC-3 all year; "today" is what the user sees on the calendar there. */
function today(now: Date): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

export class ExternalImportUnavailableError extends ApplicationError {
  constructor(message: string) {
    super({
      code: 'EXTERNAL_IMPORT_UNAVAILABLE',
      kind: 'validation',
      safeMessage: message,
      expected: true,
    });
  }
}

/** Turns the import of notes issued outside Corvo on and off for one company, and tells how it is going. */
@Injectable()
export class ExternalImportService {
  constructor(
    private readonly repository: IPortalSyncRepository,
    private readonly companies: CompanyService,
  ) {}

  async status(
    tenantId: string,
    environment: ExecutionEnvironment,
    companyId: string,
  ): Promise<ExternalImportView> {
    // 404 for a company that is not the caller's.
    await this.companies.findById(companyId, tenantId, environment);
    const target = { companyId, environment };
    const cursor = await this.repository.findCursor(tenantId, target);
    const targets = await this.repository.listTargets(tenantId);
    const { imported, pending } = await this.repository.externalImportCounts(
      tenantId,
      target,
      MAX_PROCESS_ATTEMPTS,
    );
    return {
      available: environment === 'live',
      enabled: Boolean(cursor?.externalImportFrom),
      from: cursor?.externalImportFrom ?? null,
      certificateReady: targets.some(
        (t) => t.companyId === companyId && t.environment === environment,
      ),
      lastRunAt: cursor?.lastRunAt?.toISOString() ?? null,
      lastError: cursor?.lastError ?? null,
      imported,
      pending,
    };
  }

  /** Starts importing from a day (not in the future), or stops it; imported notes stay. */
  async configure(
    tenantId: string,
    environment: ExecutionEnvironment,
    companyId: string,
    change: { enabled: boolean; from?: string },
    now: Date = new Date(),
  ): Promise<ExternalImportView> {
    await this.companies.findById(companyId, tenantId, environment);
    const from = change.enabled ? (change.from ?? null) : null;
    if (change.enabled && !from)
      throw new ExternalImportUnavailableError(
        'Choose the day to start importing from',
      );
    if (from) {
      if (environment !== 'live')
        throw new ExternalImportUnavailableError(
          'Notes issued outside Corvo are imported only in the live environment',
        );
      if (from > today(now))
        throw new ExternalImportUnavailableError(
          'The start date cannot be in the future',
        );
    }
    await this.repository.setExternalImport(
      tenantId,
      { companyId, environment },
      from,
      now,
    );
    return this.status(tenantId, environment, companyId);
  }

  /** Asks for a read on the next tick of the scheduler (every five minutes). */
  async syncNow(
    tenantId: string,
    environment: ExecutionEnvironment,
    companyId: string,
    now: Date = new Date(),
  ): Promise<ExternalImportView> {
    await this.companies.findById(companyId, tenantId, environment);
    await this.repository.requestRun(tenantId, { companyId, environment }, now);
    return this.status(tenantId, environment, companyId);
  }
}
