import type { ExecutionEnvironment } from '@/shared/domain/execution-environment';

/** A company the portal can be read for: it has a certificate that can still sign. */
export interface SyncTarget {
  companyId: string;
  environment: ExecutionEnvironment;
}

export interface PortalSyncCursor {
  lastNsu: number;
  /** Null until the first read of the company reached the end of the portal's history. */
  firstRoundDoneAt: Date | null;
  nextRunAt: Date;
  idleRuns: number;
  failures: number;
  lastRunAt: Date | null;
  lastError: string | null;
  /** `YYYY-MM-DD` the company asked to import notes issued outside Corvo from; null when it did not. */
  externalImportFrom: string | null;
}

export type PortalSyncCursorUpdate = Partial<
  PortalSyncCursor & { lastRunAt: Date; lastError: string | null }
>;

export interface NewPortalDocument {
  nsu: number;
  accessKey: string;
  documentType: string;
  eventType: string | null;
  xml: string;
  generatedAt: Date;
}

export interface StoredPortalDocument extends NewPortalDocument {
  id: string;
  attempts: number;
}

/** Everything is scoped by workspace; the isolation also holds in the database (row level security). */
export abstract class IPortalSyncRepository {
  /** Companies of the workspace with an active, unexpired certificate. */
  abstract listTargets(tenantId: string): Promise<SyncTarget[]>;
  abstract findCursor(
    tenantId: string,
    target: SyncTarget,
  ): Promise<PortalSyncCursor | null>;
  /** Creates the cursor at NSU 0, first due at `nextRunAt`; keeps an existing one. */
  abstract createCursor(
    tenantId: string,
    target: SyncTarget,
    nextRunAt: Date,
  ): Promise<void>;
  abstract updateCursor(
    tenantId: string,
    target: SyncTarget,
    update: PortalSyncCursorUpdate,
  ): Promise<void>;
  /** Writing the same NSU again changes nothing. */
  abstract saveDocument(
    tenantId: string,
    target: SyncTarget,
    document: NewPortalDocument,
  ): Promise<void>;
  /** Documents not processed yet, oldest NSU first, that were not given up on. */
  abstract listUnprocessed(
    tenantId: string,
    target: SyncTarget,
    maxAttempts: number,
    limit: number,
  ): Promise<StoredPortalDocument[]>;
  abstract markProcessed(tenantId: string, documentId: string): Promise<void>;
  abstract markFailed(
    tenantId: string,
    documentId: string,
    error: string,
  ): Promise<void>;

  /** Tax id of the company as registered, or null when it is gone. */
  abstract companyTaxId(
    tenantId: string,
    companyId: string,
  ): Promise<string | null>;
  /**
   * Turns the import of external notes on from a date (creating the cursor when needed) or off (null).
   * Turning it on stores the documents of that period again for processing and asks for a read now.
   */
  abstract setExternalImport(
    tenantId: string,
    target: SyncTarget,
    from: string | null,
    now: Date,
  ): Promise<void>;
  /** Asks for a read on the next tick of the scheduler. */
  abstract requestRun(
    tenantId: string,
    target: SyncTarget,
    now: Date,
  ): Promise<void>;
  /** How many notes were imported so far, and how many portal documents still wait to be processed. */
  abstract externalImportCounts(
    tenantId: string,
    target: SyncTarget,
    maxAttempts: number,
  ): Promise<{ imported: number; pending: number }>;
  /** True when the company has an invoice made from this DPS (a note Corvo itself is issuing). */
  abstract hasInvoiceOfDps(
    tenantId: string,
    target: SyncTarget,
    dpsId: string,
  ): Promise<boolean>;
}
