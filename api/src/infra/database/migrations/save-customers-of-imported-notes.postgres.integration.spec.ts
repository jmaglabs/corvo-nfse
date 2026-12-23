import { randomUUID } from 'node:crypto';
import {
  createRestrictedRuntimeDatabase,
  localTestDatabaseUrl,
  type RestrictedRuntimeDatabase,
} from '../testing/restricted-runtime-database';
import { SaveCustomersOfImportedNotes1795400000000 } from './1795400000000-SaveCustomersOfImportedNotes';

const url = localTestDatabaseUrl();
const describePostgres = url ? describe : describe.skip;

const NEW = '11222333000181';
const SAVED = '11444777000161';
const EDITED_LATER = '52998224725';
const ISSUED_BY_CORVO = '19131243000197';

type Row = {
  tenant_id: string;
  tax_id: string;
  name: string;
  email: string | null;
  last_used_at: Date;
};

describePostgres('customers of the notes already imported', () => {
  let db: RestrictedRuntimeDatabase;
  const tenant = randomUUID();
  const other = randomUUID();
  const companies = { [tenant]: randomUUID(), [other]: randomUUID() };

  const note = (
    owner: string,
    customer: Record<string, unknown>,
    issuedAt: string,
    key = 'external:',
  ) =>
    db.admin.query(
      `INSERT INTO ${db.table('nfse_invoices')}
        (company_id, tenant_id, environment, status, customer_snapshot, service_snapshot, tax_snapshot, amount, competence_date, idempotency_key, issued_at)
       VALUES ($1, $2, 'live', 'authorized', $3::jsonb, '{}', '{}', 10, '2026-05-01', $4 || gen_random_uuid(), $5)`,
      [companies[owner], owner, JSON.stringify(customer), key, issuedAt],
    );
  const customers = () =>
    db.admin.query<Row[]>(
      `SELECT tenant_id, tax_id, name, email, last_used_at FROM ${db.table('customers')} ORDER BY tenant_id, tax_id`,
    );
  const migrate = async (direction: 'up' | 'down') => {
    const runner = db.admin.createQueryRunner();
    try {
      await new SaveCustomersOfImportedNotes1795400000000()[direction](runner);
    } finally {
      await runner.release();
    }
  };

  beforeAll(async () => {
    db = await createRestrictedRuntimeDatabase(url!, 'imported_customers');
    for (const owner of [tenant, other]) {
      await db.admin.query(
        `INSERT INTO ${db.table('tenants')} (id) VALUES ($1)`,
        [owner],
      );
      await db.admin.query(
        `INSERT INTO ${db.table('nfse_companies')} (id, tenant_id, legal_name, tax_id, environment) VALUES ($1, $2, 'Empresa Teste', '19131243000197', 'live')`,
        [companies[owner], owner],
      );
    }
    await db.admin.query(
      `INSERT INTO ${db.table('customers')} (tenant_id, environment, tax_id, name, email) VALUES ($1, 'live', $2, 'Nome Editado', NULL)`,
      [tenant, SAVED],
    );
    await note(
      tenant,
      { taxId: NEW, name: 'Antigo', email: 'antigo@x.test' },
      '2026-01-10T12:00:00Z',
    );
    await note(
      tenant,
      { taxId: NEW, name: ' Cliente Novo ', email: 'novo@x.test' },
      '2026-06-10T12:00:00Z',
    );
    await note(
      tenant,
      { taxId: SAVED, name: 'Da Nota', email: 'nota@x.test' },
      '2026-06-10T12:00:00Z',
    );
    await note(
      tenant,
      { taxId: EDITED_LATER, name: 'Maria', email: 'a'.repeat(256) },
      '2026-06-10T12:00:00Z',
    );
    await note(other, { taxId: NEW, name: 'Outra' }, '2026-02-10T12:00:00Z');
    // None of these become a customer.
    await note(tenant, {}, '2026-06-10T12:00:00Z');
    await note(tenant, { name: 'Sem documento' }, '2026-06-10T12:00:00Z');
    await note(tenant, { taxId: '123', name: 'X' }, '2026-06-10T12:00:00Z');
    await note(
      tenant,
      { taxId: '39053344705', name: 'Consumidor' },
      '2026-06-10T12:00:00Z',
    );
    await note(
      tenant,
      { taxId: ISSUED_BY_CORVO, name: 'Da Corvo' },
      '2026-06-10T12:00:00Z',
      'key-',
    );
  }, 180000);
  afterAll(async () => {
    await db?.close();
  });

  it('saves one customer per document with the newest note, leaves saved ones alone, and can go back', async () => {
    const before = await customers();
    expect(before).toHaveLength(1);

    await migrate('up');
    await migrate('up');

    const rows = await customers();
    expect(rows).toHaveLength(4);
    const of = (owner: string, taxId: string) =>
      rows.find((row) => row.tenant_id === owner && row.tax_id === taxId);
    expect(of(tenant, NEW)).toMatchObject({
      name: 'Cliente Novo',
      email: 'novo@x.test',
      last_used_at: new Date('2026-06-10T12:00:00Z'),
    });
    expect(of(tenant, EDITED_LATER)).toMatchObject({
      name: 'Maria',
      email: null,
    });
    expect(of(tenant, SAVED)).toEqual(before[0]);
    expect(of(other, NEW)).toMatchObject({ name: 'Outra', email: null });

    // An edit made after the migration survives going back.
    await db.admin.query(
      `UPDATE ${db.table('customers')} SET name = 'Maria Editada', updated_at = clock_timestamp() WHERE tax_id = $1`,
      [EDITED_LATER],
    );
    await migrate('down');
    expect((await customers()).map((row) => row.name).sort()).toEqual([
      'Maria Editada',
      'Nome Editado',
    ]);
  });
});
