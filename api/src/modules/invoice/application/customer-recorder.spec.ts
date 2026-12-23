import { Invoice } from '../domain/invoice';
import { CustomerRecorder } from './customer-recorder';

const TENANT = '01927de2-1234-7890-abcd-ef0123456789';

const FOREIGN = {
  country: 'US',
  postalCode: '10001',
  city: 'New York',
  region: 'NY',
  street: 'Main St',
  number: '1',
  district: 'Midtown',
};

const invoiceFor = (
  customer: {
    taxId?: string;
    name: string;
    email?: string;
    foreign?: typeof FOREIGN & {
      taxId?: string;
      noTaxIdReason?: 'exempt' | 'not_required';
    };
  } | null,
  environment: 'test' | 'live' = 'live',
) =>
  Invoice.create(
    {
      environment,
      companyId: '01927de2-aaaa-7890-abcd-ef0123456789',
      customer,
      service: {
        description: 'Consultoria',
        code: '010601',
        municipalityCode: '3550308',
      },
      amount: 100,
      competenceDate: new Date('2026-11-10'),
    },
    TENANT,
  );

describe('CustomerRecorder', () => {
  const directory = {
    remember: jest.fn(),
    rememberForeign: jest.fn(),
    addImported: jest.fn(),
  };
  const recorder = new CustomerRecorder(directory as never);
  beforeEach(() => {
    jest.clearAllMocks();
    directory.remember.mockResolvedValue(undefined);
    directory.rememberForeign.mockResolvedValue(undefined);
  });

  it('remembers the customer of the invoice in its workspace and environment', async () => {
    await recorder.rememberFrom(
      invoiceFor({
        taxId: '11222333000181',
        name: ' Acme Ltda ',
        email: 'financeiro@acme.test',
      }),
    );
    expect(directory.remember).toHaveBeenCalledWith(
      { tenantId: TENANT, environment: 'live' },
      {
        taxId: '11222333000181',
        name: 'Acme Ltda',
        email: 'financeiro@acme.test',
      },
    );
  });

  it('keeps test and live apart', async () => {
    await recorder.rememberFrom(
      invoiceFor({ taxId: '52998224725', name: 'Maria' }, 'test'),
    );
    expect(directory.remember).toHaveBeenCalledWith(
      { tenantId: TENANT, environment: 'test' },
      { taxId: '52998224725', name: 'Maria', email: null },
    );
  });

  it.each([
    ['an invoice without tomador', null],
    ['a customer without document', { name: 'Maria' }],
    [
      'the placeholder name of a request without name',
      { taxId: '52998224725', name: 'Consumidor' },
    ],
    [
      'a name longer than the DPS accepts',
      { taxId: '52998224725', name: 'x'.repeat(301) },
    ],
  ])('does not remember %s', async (_case, customer) => {
    await recorder.rememberFrom(invoiceFor(customer));
    expect(directory.remember).not.toHaveBeenCalled();
  });

  it('remembers a customer abroad with NIF and without NIF, never through the CPF/CNPJ path', async () => {
    const withNif = { ...FOREIGN, taxId: '123456789' };
    await recorder.rememberFrom(
      invoiceFor({ name: ' Globex Inc ', foreign: withNif }),
    );
    expect(directory.rememberForeign).toHaveBeenCalledWith(
      { tenantId: TENANT, environment: 'live' },
      { name: 'Globex Inc', email: null, foreign: withNif },
    );
    const noNif = { ...FOREIGN, noTaxIdReason: 'exempt' as const };
    await recorder.rememberFrom(
      invoiceFor({ name: 'Initech', email: 'ap@initech.test', foreign: noNif }),
    );
    expect(directory.rememberForeign).toHaveBeenLastCalledWith(
      { tenantId: TENANT, environment: 'live' },
      { name: 'Initech', email: 'ap@initech.test', foreign: noNif },
    );
    expect(directory.remember).not.toHaveBeenCalled();
  });

  it('does not fail the emission when saving a customer abroad fails', async () => {
    directory.rememberForeign.mockRejectedValue(new Error('db down'));
    await expect(
      recorder.rememberFrom(
        invoiceFor({
          name: 'Globex Inc',
          foreign: { ...FOREIGN, taxId: '123456789' },
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('never fails the emission when the directory fails', async () => {
    directory.remember.mockRejectedValue(new Error('db down'));
    await expect(
      recorder.rememberFrom(
        invoiceFor({ taxId: '52998224725', name: 'Maria' }),
      ),
    ).resolves.toBeUndefined();
  });
});

describe('CustomerRecorder.rememberImported', () => {
  const directory = { remember: jest.fn(), addImported: jest.fn() };
  const recorder = new CustomerRecorder(directory as never);
  const issuedAt = new Date('2026-05-04T13:01:00Z');
  const imported = (
    customer: { taxId?: string; name: string; email?: string } | null,
  ) =>
    Invoice.createExternal({
      companyId: '01927de2-aaaa-7890-abcd-ef0123456789',
      tenantId: TENANT,
      accessKey: '1'.repeat(50),
      nfseNumber: 1,
      customer,
      service: {
        description: 'Consultoria',
        code: '010601',
        municipalityCode: '3550308',
      },
      amount: 100,
      competenceDate: new Date('2026-05-04'),
      issuedAt,
    });
  beforeEach(() => {
    jest.resetAllMocks();
    directory.addImported.mockResolvedValue(undefined);
  });

  it('saves the customer with the issue date of the note, never through the fill path', async () => {
    await recorder.rememberImported(
      imported({
        taxId: '11222333000181',
        name: ' Acme Ltda ',
        email: 'a@acme.test',
      }),
    );
    expect(directory.addImported).toHaveBeenCalledWith(
      { tenantId: TENANT, environment: 'live' },
      {
        taxId: '11222333000181',
        name: 'Acme Ltda',
        email: 'a@acme.test',
        usedAt: issuedAt,
      },
    );
    expect(directory.remember).not.toHaveBeenCalled();
  });

  it('drops an e-mail too long for the directory and keeps the customer', async () => {
    await recorder.rememberImported(
      imported({
        taxId: '52998224725',
        name: 'Maria',
        email: `${'a'.repeat(250)}@x.test`,
      }),
    );
    expect(directory.addImported).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ email: null }),
    );
  });

  it.each([
    ['no customer', null],
    ['no document', { name: 'Maria' }],
    ['an invalid document', { taxId: '123', name: 'Maria' }],
    ['a blank name', { taxId: '52998224725', name: '  ' }],
    ['the placeholder name', { taxId: '52998224725', name: 'Consumidor' }],
    ['a name too long', { taxId: '52998224725', name: 'a'.repeat(301) }],
  ])('skips %s', async (_, customer) => {
    await recorder.rememberImported(imported(customer));
    expect(directory.addImported).not.toHaveBeenCalled();
  });

  it('never fails the import when the directory fails', async () => {
    directory.addImported.mockRejectedValue(new Error('db down'));
    await expect(
      recorder.rememberImported(
        imported({ taxId: '52998224725', name: 'Maria' }),
      ),
    ).resolves.toBeUndefined();
  });
});
