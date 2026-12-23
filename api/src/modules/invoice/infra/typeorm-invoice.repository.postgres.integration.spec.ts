import { randomUUID } from 'node:crypto';
import {
  createRestrictedRuntimeDatabase,
  localTestDatabaseUrl,
  type RestrictedRuntimeDatabase,
} from '@/infra/database/testing/restricted-runtime-database';
import { TypeOrmRepositoryHelper } from '@/infra/persistence/typeorm/typeorm-repository.helper';
import { TypeOrmTransactionContext } from '@/infra/persistence/typeorm/typeorm-transaction-context';
import type { ListInvoicesFilters } from '../domain/invoice.repository';
import { TypeOrmInvoiceRepository } from './typeorm-invoice.repository';

const url = localTestDatabaseUrl();
const describePostgres = url ? describe : describe.skip;

describePostgres('totals and status filter of the notes list', () => {
  let db: RestrictedRuntimeDatabase;
  let repo: TypeOrmInvoiceRepository;
  const tenant = randomUUID();
  const other = randomUUID();
  const company = randomUUID();
  const sibling = randomUUID();
  const foreign = randomUUID();
  const testing = randomUUID();

  const insert = (
    owner: string,
    companyId: string,
    status: string,
    count: number,
    over: { environment?: string; key?: string; scheduledFor?: string } = {},
  ) =>
    db.admin.query(
      `INSERT INTO ${db.table('nfse_invoices')}
        (company_id, tenant_id, environment, status, customer_snapshot, service_snapshot, tax_snapshot, amount, competence_date, idempotency_key, scheduled_for)
       SELECT $1, $2, $3, $4, '{}', '{}', '{}', 10, '2026-05-01', $5 || gen_random_uuid(), $6::timestamptz FROM generate_series(1, $7)`,
      [
        companyId,
        owner,
        over.environment ?? 'live',
        status,
        over.key ?? 'key-',
        over.scheduledFor ?? null,
        count,
      ],
    );

  beforeAll(async () => {
    db = await createRestrictedRuntimeDatabase(url!, 'invoice_counts');
    await db.admin.query(
      `INSERT INTO ${db.table('tenants')} (id) VALUES ($1), ($2)`,
      [tenant, other],
    );
    for (const [id, owner, taxId, environment] of [
      [company, tenant, '11222333000181', 'live'],
      [sibling, tenant, '11444777000161', 'live'],
      [foreign, other, '11222333000181', 'live'],
      [testing, tenant, '11222333000181', 'test'],
    ])
      await db.admin.query(
        `INSERT INTO ${db.table('nfse_companies')} (id, tenant_id, legal_name, tax_id, environment) VALUES ($1, $2, 'Empresa Teste', $3, $4)`,
        [id, owner, taxId, environment],
      );
    // The old cancelled notes sit behind more than one page of newer ones.
    await insert(tenant, company, 'cancelled', 60, { key: 'external:' });
    await insert(tenant, company, 'authorized', 70, { key: 'external:' });
    await insert(tenant, company, 'authorized', 5);
    await insert(tenant, company, 'manual_review', 2);
    await insert(tenant, company, 'queued', 1);
    await insert(tenant, company, 'queued', 1, {
      scheduledFor: '2020-01-01T12:00:00Z',
    });
    await insert(tenant, company, 'queued', 3, {
      scheduledFor: '2999-01-01T12:00:00Z',
    });
    // None of these belong to the company and environment being read.
    await insert(tenant, testing, 'authorized', 4, { environment: 'test' });
    await insert(tenant, sibling, 'authorized', 6);
    await insert(other, foreign, 'authorized', 9);
    repo = new TypeOrmInvoiceRepository(
      new TypeOrmRepositoryHelper(db.runtime, new TypeOrmTransactionContext()),
    );
  }, 180000);
  afterAll(async () => {
    await db?.close();
  });

  const live: ListInvoicesFilters = { environment: 'live', companyId: company };

  it('counts every note of the company, not a page', async () => {
    const counts = await repo.countByStatus(tenant, live);
    expect(counts).toMatchObject({ total: 142, scheduled: 3 });
    expect(counts.byStatus).toMatchObject({
      authorized: 75,
      cancelled: 60,
      manual_review: 2,
      queued: 5,
      rejected: 0,
    });
  });

  it('counts only the chosen origin and environment', async () => {
    const external = await repo.countByStatus(tenant, {
      ...live,
      origin: 'external',
    });
    expect(external.total).toBe(130);
    expect(external.byStatus.authorized).toBe(70);
    const test = await repo.countByStatus(tenant, {
      environment: 'test',
    });
    expect(test.total).toBe(4);
  });

  it('counts nothing of another tenant', async () => {
    expect((await repo.countByStatus(other, live)).total).toBe(0);
  });

  it.each([
    [{ status: 'cancelled' }, 60],
    [{ status: 'authorized', origin: 'external' }, 70],
    [{ scheduled: true }, 3],
    [{ scheduled: false }, 139],
  ] as Array<[ListInvoicesFilters, number]>)(
    'walks every page of %j',
    async (filter, expected) => {
      const ids = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await repo.listPage(
          tenant,
          { ...live, ...filter },
          { limit: 50, cursor },
        );
        page.data.forEach((invoice) => {
          if (filter.status) expect(invoice.status).toBe(filter.status);
          ids.add(invoice.id);
        });
        cursor = page.pagination.nextCursor ?? undefined;
      } while (cursor);
      expect(ids.size).toBe(expected);
    },
  );
});
