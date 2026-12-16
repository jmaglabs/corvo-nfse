import { randomUUID } from 'node:crypto';
import {
  createRestrictedRuntimeDatabase,
  localTestDatabaseUrl,
  type RestrictedRuntimeDatabase,
} from '../testing/restricted-runtime-database';
import { DefaultNfeOffWithoutSettings1795200000000 } from './1795200000000-DefaultNfeOffWithoutSettings';

const url = localTestDatabaseUrl();
const describePostgres = url ? describe : describe.skip;

describePostgres('NF-e off for companies without NF-e data', () => {
  let db: RestrictedRuntimeDatabase;
  const tenant = randomUUID();
  const serviceOnly = randomUUID();
  const withNfeData = randomUUID();
  const productOnly = randomUUID();

  beforeAll(async () => {
    db = await createRestrictedRuntimeDatabase(url!, 'default_nfe_off');
    await db.admin.query(
      `INSERT INTO ${db.table('tenants')} (id) VALUES ($1)`,
      [tenant],
    );
    for (const [id, taxId, nfse] of [
      [serviceOnly, '11222333000181', true],
      [withNfeData, '11444777000161', true],
      [productOnly, '19131243000197', false],
    ] as const)
      await db.admin.query(
        `INSERT INTO ${db.table('nfse_companies')} (id, tenant_id, legal_name, tax_id, environment, issues_nfse, issues_nfe) VALUES ($1, $2, 'Empresa Teste', $3, 'live', $4, true)`,
        [id, tenant, taxId, nfse],
      );
    await db.admin.query(
      `INSERT INTO ${db.table('company_nfe_settings')} (company_id, tenant_id) VALUES ($1, $2)`,
      [withNfeData, tenant],
    );
  }, 180000);
  afterAll(async () => {
    await db?.close();
  });

  it('turns NF-e off only where there is no NF-e data and NFS-e stays on', async () => {
    const queryRunner = db.admin.createQueryRunner();
    try {
      await new DefaultNfeOffWithoutSettings1795200000000().up(queryRunner);
    } finally {
      await queryRunner.release();
    }
    const rows = await db.admin.query<
      Array<{ id: string; issues_nfe: boolean }>
    >(`SELECT id, issues_nfe FROM ${db.table('nfse_companies')}`);
    expect(
      Object.fromEntries(rows.map((row) => [row.id, row.issues_nfe])),
    ).toEqual({
      [serviceOnly]: false,
      [withNfeData]: true,
      [productOnly]: true,
    });
  });
});
