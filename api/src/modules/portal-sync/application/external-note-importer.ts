import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseNfseXml, type InfoPessoa } from 'open-nfse';
import { queueFor } from '@/infra/redis/queue-routing';
import { QUEUE_RETENTION } from '@/infra/redis/queue-retention';
import { BullmqQueueService } from '@/infra/redis/bullmq-queue.service';
import {
  DOCUMENT_STORAGE,
  type IDocumentStorage,
} from '@/infra/storage/domain/document-storage';
import type { ExecutionEnvironment } from '@/shared/domain/execution-environment';
import {
  Invoice,
  type CustomerSnapshot,
} from '@/modules/invoice/domain/invoice';
import { CustomerRecorder } from '@/modules/invoice/application/customer-recorder';
import { InvoiceEvent } from '@/modules/invoice/domain/invoice-event';
import {
  INVOICE_EVENT_REPOSITORY,
  INVOICE_REPOSITORY,
  type IInvoiceEventRepository,
  type IInvoiceRepository,
} from '@/modules/invoice/domain/invoice.repository';
import {
  IPortalSyncRepository,
  type StoredPortalDocument,
} from '../domain/portal-sync.repository';

/** The company asked to import the notes issued outside Corvo from this date on. */
export interface ExternalImportSettings {
  /** `YYYY-MM-DD`, in Brasília time. */
  from: string;
  /** Tax id of the company: only notes it issued as the provider are imported. */
  taxId: string;
}

export interface ExternalImportContext {
  tenantId: string;
  companyId: string;
  environment: ExecutionEnvironment;
  externalImport: ExternalImportSettings;
}

export type ExternalImportResult =
  'imported' | 'before-start' | 'not-issuer' | 'known' | 'test-environment';

const alnum = (value: string) =>
  value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();

/** Midnight of a calendar day in Brasília (UTC-3, no daylight saving time since 2019). */
function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00-03:00`);
}

function customerOf(taker: InfoPessoa | undefined): CustomerSnapshot | null {
  if (!taker) return null;
  const id = taker.identificador;
  const taxId = 'CNPJ' in id ? id.CNPJ : 'CPF' in id ? id.CPF : undefined;
  const place = taker.end?.localidade;
  const national = place && 'endNac' in place ? place.endNac : undefined;
  return {
    ...(taxId ? { taxId } : {}),
    name: taker.xNome,
    ...(taker.email ? { email: taker.email } : {}),
    ...(taker.end && national
      ? {
          address: {
            street: taker.end.xLgr,
            number: taker.end.nro,
            ...(taker.end.xCpl ? { complement: taker.end.xCpl } : {}),
            district: taker.end.xBairro,
            zip: national.CEP,
            cityCode: national.cMun,
          },
        }
      : {}),
  };
}

function isUniqueViolation(error: unknown): boolean {
  const code =
    (error as { code?: string }).code ??
    (error as { driverError?: { code?: string } }).driverError?.code;
  return code === '23505';
}

/**
 * Turns a note of the portal feed that someone else issued for the company (another system, the
 * portal itself) into an authorized invoice of Corvo. It spends no credit, calls no webhook and
 * never touches Corvo's DPS numbering. The same note is never imported twice, and a note Corvo itself
 * issued is left alone. A cancellation of the note arrives later as a portal event and cancels it.
 */
@Injectable()
export class ExternalNoteImporter {
  private readonly logger = new Logger(ExternalNoteImporter.name);

  constructor(
    @Inject(INVOICE_REPOSITORY) private readonly invoices: IInvoiceRepository,
    @Inject(INVOICE_EVENT_REPOSITORY)
    private readonly timeline: IInvoiceEventRepository,
    @Inject(DOCUMENT_STORAGE) private readonly storage: IDocumentStorage,
    private readonly queues: BullmqQueueService,
    private readonly repository: IPortalSyncRepository,
    private readonly customers: CustomerRecorder,
  ) {}

  /** Throws when the note cannot be read or saved, so it is tried again later. */
  async import(
    document: StoredPortalDocument,
    context: ExternalImportContext,
  ): Promise<ExternalImportResult> {
    // The simulator and the test environment never have notes from outside.
    if (context.environment !== 'live') return 'test-environment';
    const settings = context.externalImport;
    // The access key carries the provider: 7 city digits, environment, type of inscription, 14 digits of the tax id.
    if (alnum(document.accessKey.slice(9, 23)) !== alnum(settings.taxId))
      return 'not-issuer';

    const note = parseNfseXml(document.xml).infNFSe;
    const { infDPS } = note.DPS;
    if (infDPS.dhEmi < startOfDay(settings.from)) return 'before-start';

    const target = {
      companyId: context.companyId,
      environment: context.environment,
    };
    const known =
      (await this.invoices.findByAccessKeyAndTenantId(
        document.accessKey,
        context.tenantId,
        context.environment,
      )) ||
      // A note Corvo is issuing right now: it reaches the feed before Corvo records the authorization.
      (await this.repository.hasInvoiceOfDps(
        context.tenantId,
        target,
        infDPS.Id,
      ));
    if (known) return 'known';

    const issuedAt =
      note.dhProc instanceof Date && !Number.isNaN(note.dhProc.getTime())
        ? note.dhProc
        : infDPS.dhEmi;
    const place =
      'cLocPrestacao' in infDPS.serv.locPrest
        ? infDPS.serv.locPrest.cLocPrestacao
        : undefined;
    const invoice = Invoice.createExternal({
      companyId: context.companyId,
      tenantId: context.tenantId,
      accessKey: document.accessKey,
      nfseNumber: Number(note.nNFSe),
      customer: customerOf(infDPS.toma),
      service: {
        description: infDPS.serv.cServ.xDescServ,
        code: infDPS.serv.cServ.cTribNac,
        municipalityCode: note.cLocIncid ?? place ?? infDPS.cLocEmi,
      },
      amount: infDPS.valores.vServPrest.vServ,
      competenceDate: infDPS.dCompet,
      issuedAt,
    });

    // The XML first: an invoice without its file would show a note nobody can open.
    await this.storage.saveXml(
      context.tenantId,
      invoice.id,
      document.xml,
      invoice.storageEnvironment,
    );
    try {
      await this.invoices.insert(invoice, context.tenantId);
    } catch (error: unknown) {
      // Another worker imported it between the check and the insert.
      if (isUniqueViolation(error)) return 'known';
      throw error;
    }
    // Best effort: it never throws, so the note stays imported.
    await this.customers.rememberImported(invoice);
    await this.timeline.savePortalEntry(
      InvoiceEvent.fromPortal(
        invoice.id,
        'authorized',
        'authorized',
        { event: 'NFSE', nsu: document.nsu },
        'Nota emitida fora do Corvo, importada do portal nacional',
      ),
      context.tenantId,
    );
    await this.prepareDocuments(invoice);
    return 'imported';
  }

  /** The PDF comes from the stored XML; when this fails, document recovery picks the invoice up. */
  private async prepareDocuments(invoice: Invoice): Promise<void> {
    try {
      await this.queues.add(
        queueFor('nfse-doc-prep', invoice.environment),
        'prepare',
        {
          invoiceId: invoice.id,
          companyId: invoice.companyId,
          tenantId: invoice.tenantId,
        },
        {
          attempts: 5,
          backoffMs: 10000,
          ...QUEUE_RETENTION['nfse-doc-prep'],
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        { err: error, invoiceId: invoice.id },
        'Document recovery will prepare the imported note',
      );
    }
  }
}
