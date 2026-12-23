const parseNfseXml = jest.fn();
jest.mock('open-nfse', () => ({
  ...jest.requireActual<Record<string, unknown>>('open-nfse'),
  parseNfseXml: (xml: string) => parseNfseXml(xml) as unknown,
}));

import { ACCESS_KEY } from '../__fixtures__/portal-events';
import type { StoredPortalDocument } from '../domain/portal-sync.repository';
import {
  ExternalNoteImporter,
  type ExternalImportContext,
} from './external-note-importer';

const TENANT = '0b1f5c1e-6a0e-4d6e-9c55-6f4c9f1f0a01';
const COMPANY = '5d0c8a52-2f4b-4c1b-8d0d-0d6c1a9e1b02';
// The provider inside ACCESS_KEY.
const TAX_ID = ACCESS_KEY.slice(9, 23);

const context: ExternalImportContext = {
  tenantId: TENANT,
  companyId: COMPANY,
  environment: 'live',
  externalImport: { from: '2026-05-01', taxId: TAX_ID },
};

const stored: StoredPortalDocument = {
  id: 'doc-1',
  nsu: 7,
  accessKey: ACCESS_KEY,
  documentType: 'NFSE',
  eventType: null,
  xml: '<NFSe/>',
  generatedAt: new Date('2026-05-04T10:05:00-03:00'),
  attempts: 0,
};

function note(over: { dhEmi?: Date; toma?: unknown } = {}) {
  return {
    infNFSe: {
      nNFSe: '123',
      dhProc: new Date('2026-05-04T10:01:00-03:00'),
      cLocIncid: '3550308',
      DPS: {
        infDPS: {
          Id: 'DPS355030821005747530001000001000000000000012',
          dhEmi: over.dhEmi ?? new Date('2026-05-04T10:00:00-03:00'),
          dCompet: new Date('2026-05-04T00:00:00-03:00'),
          cLocEmi: '3550308',
          serv: {
            locPrest: { cLocPrestacao: '3304557' },
            cServ: { cTribNac: '010101', xDescServ: 'Consultoria' },
          },
          valores: { vServPrest: { vServ: 1234.56 } },
          toma: over.toma ?? {
            identificador: { CNPJ: '11222333000181' },
            xNome: 'Cliente Ltda',
            email: 'cliente@example.com',
            end: {
              localidade: { endNac: { cMun: '3550308', CEP: '01001000' } },
              xLgr: 'Rua A',
              nro: '10',
              xBairro: 'Centro',
            },
          },
        },
      },
    },
  };
}

function setup(existing: unknown = null, ownDps = false) {
  const invoices = {
    findByAccessKeyAndTenantId: jest.fn().mockResolvedValue(existing),
    insert: jest.fn().mockResolvedValue(undefined),
  };
  const timeline = { savePortalEntry: jest.fn().mockResolvedValue(true) };
  const storage = { saveXml: jest.fn().mockResolvedValue(undefined) };
  const queues = { add: jest.fn().mockResolvedValue(undefined) };
  const repository = { hasInvoiceOfDps: jest.fn().mockResolvedValue(ownDps) };
  const customers = {
    rememberImported: jest.fn().mockResolvedValue(undefined),
  };
  const importer = new ExternalNoteImporter(
    invoices as never,
    timeline as never,
    storage as never,
    queues as never,
    repository as never,
    customers as never,
  );
  return {
    importer,
    invoices,
    timeline,
    storage,
    queues,
    repository,
    customers,
  };
}

describe('ExternalNoteImporter', () => {
  beforeEach(() => parseNfseXml.mockReset());

  it('imports a note the company issued as an authorized invoice keyed by its access key', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices, storage, timeline, queues } = setup();

    await expect(importer.import(stored, context)).resolves.toBe('imported');

    const invoice = (invoices.insert.mock.calls[0] as unknown[])[0] as {
      toSnapshot: () => Record<string, unknown>;
      id: string;
    };
    const snapshot = invoice.toSnapshot();
    expect(snapshot).toMatchObject({
      status: 'authorized',
      environment: 'live',
      accessKey: ACCESS_KEY,
      nfseNumber: 123,
      amount: 1234.56,
      idempotencyKey: `external:${ACCESS_KEY}`,
      dpsId: null,
      dpsNumber: null,
      customerSnapshot: {
        taxId: '11222333000181',
        name: 'Cliente Ltda',
        email: 'cliente@example.com',
        address: { street: 'Rua A', zip: '01001000', cityCode: '3550308' },
      },
      serviceSnapshot: {
        description: 'Consultoria',
        code: '010101',
        municipalityCode: '3550308',
      },
    });
    // The file is stored before the row, so a row never points at a missing XML.
    expect(storage.saveXml.mock.invocationCallOrder[0]).toBeLessThan(
      invoices.insert.mock.invocationCallOrder[0],
    );
    expect(storage.saveXml).toHaveBeenCalledWith(
      TENANT,
      invoice.id,
      '<NFSe/>',
      'live',
    );
    expect(timeline.savePortalEntry).toHaveBeenCalledTimes(1);
    expect(queues.add).toHaveBeenCalledWith(
      'nfse-doc-prep',
      'prepare',
      { invoiceId: invoice.id, companyId: COMPANY, tenantId: TENANT },
      expect.any(Object),
    );
  });

  it('imports a note without a taker', async () => {
    parseNfseXml.mockReturnValue(note({ toma: null }));
    parseNfseXml.mockReturnValue({
      infNFSe: {
        ...note().infNFSe,
        DPS: {
          infDPS: { ...note().infNFSe.DPS.infDPS, toma: undefined },
        },
      },
    });
    const { importer, invoices } = setup();

    await importer.import(stored, context);

    const invoice = (invoices.insert.mock.calls[0] as unknown[])[0] as {
      toSnapshot: () => { customerSnapshot: unknown };
    };
    expect(invoice.toSnapshot().customerSnapshot).toBeNull();
  });

  it('ignores a note another company issued to this one', async () => {
    const { importer, invoices } = setup();

    await expect(
      importer.import(stored, {
        ...context,
        externalImport: { from: '2026-05-01', taxId: '11222333000181' },
      }),
    ).resolves.toBe('not-issuer');
    expect(invoices.insert).not.toHaveBeenCalled();
  });

  it('compares the tax id ignoring punctuation and case', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer } = setup();
    const formatted = `${TAX_ID.slice(0, 2)}.${TAX_ID.slice(2, 5)}.${TAX_ID.slice(5, 8)}/${TAX_ID.slice(8, 12)}-${TAX_ID.slice(12)}`;

    await expect(
      importer.import(stored, {
        ...context,
        externalImport: { from: '2026-05-01', taxId: formatted },
      }),
    ).resolves.toBe('imported');
  });

  it('ignores a note issued before the start date, in Brasília time', async () => {
    parseNfseXml.mockReturnValue(
      note({ dhEmi: new Date('2026-04-30T23:59:00-03:00') }),
    );
    const { importer, invoices } = setup();

    await expect(importer.import(stored, context)).resolves.toBe(
      'before-start',
    );
    expect(invoices.insert).not.toHaveBeenCalled();
  });

  it('takes a note issued in the first minute of the start date', async () => {
    parseNfseXml.mockReturnValue(
      note({ dhEmi: new Date('2026-05-01T00:00:00-03:00') }),
    );
    const { importer } = setup();

    await expect(importer.import(stored, context)).resolves.toBe('imported');
  });

  it('leaves alone a note Corvo already has, by access key', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices, storage } = setup({ id: 'existing' });

    await expect(importer.import(stored, context)).resolves.toBe('known');
    expect(invoices.insert).not.toHaveBeenCalled();
    expect(storage.saveXml).not.toHaveBeenCalled();
  });

  it('leaves alone a note Corvo is issuing right now, found by its DPS', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices, repository } = setup(null, true);

    await expect(importer.import(stored, context)).resolves.toBe('known');
    expect(repository.hasInvoiceOfDps).toHaveBeenCalledWith(
      TENANT,
      { companyId: COMPANY, environment: 'live' },
      'DPS355030821005747530001000001000000000000012',
    );
    expect(invoices.insert).not.toHaveBeenCalled();
  });

  it('treats a duplicate that another worker inserted first as already known', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices, queues } = setup();
    invoices.insert.mockRejectedValue(
      Object.assign(new Error('duplicate'), { code: '23505' }),
    );

    await expect(importer.import(stored, context)).resolves.toBe('known');
    expect(queues.add).not.toHaveBeenCalled();
  });

  it('keeps a failure to save for another try', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices } = setup();
    invoices.insert.mockRejectedValue(new Error('db down'));

    await expect(importer.import(stored, context)).rejects.toThrow('db down');
  });

  it('keeps a note whose XML cannot be read for another try', async () => {
    parseNfseXml.mockImplementation(() => {
      throw new Error('bad xml');
    });
    const { importer } = setup();

    await expect(importer.import(stored, context)).rejects.toThrow('bad xml');
  });

  it('never imports in the test environment', async () => {
    const { importer, invoices } = setup();

    await expect(
      importer.import(stored, { ...context, environment: 'test' }),
    ).resolves.toBe('test-environment');
    expect(invoices.insert).not.toHaveBeenCalled();
  });

  it('still imports when the preparation job cannot be queued', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, queues } = setup();
    queues.add.mockRejectedValue(new Error('redis down'));

    await expect(importer.import(stored, context)).resolves.toBe('imported');
  });

  it('saves the customer once the note is in, and not again for a note already known', async () => {
    parseNfseXml.mockReturnValue(note());
    const { importer, invoices, customers } = setup();

    await importer.import(stored, context);

    const inserted = (invoices.insert.mock.calls[0] as unknown[])[0];
    expect(customers.rememberImported).toHaveBeenCalledTimes(1);
    expect(customers.rememberImported).toHaveBeenCalledWith(inserted);
    expect(invoices.insert.mock.invocationCallOrder[0]).toBeLessThan(
      customers.rememberImported.mock.invocationCallOrder[0],
    );

    const again = setup({ id: 'known' });
    await again.importer.import(stored, context);
    expect(again.customers.rememberImported).not.toHaveBeenCalled();
  });
});
