import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { runWithTenant } from '@/infra/persistence/typeorm/tenant-context.storage';
import type { ForeignCustomer } from '../domain/foreign-customer';
import {
  CustomerAlreadyExistsError,
  CustomerDirectory,
  type CustomerKey,
  type CustomerListFilter,
  type CustomerListResult,
  type CustomerNfeData,
  type CustomerScope,
  type SavedCustomer,
} from '../domain/customer-directory';
import { CustomerOrmEntity } from './customer.orm-entity';

function toIndIeDest(value: number | null): 1 | 2 | 9 | null {
  return value === 1 || value === 2 || value === 9 ? value : null;
}

function toForeign(row: CustomerOrmEntity): ForeignCustomer | null {
  if (!row.foreignCountry || !row.foreignAddress) return null;
  return {
    ...(row.foreignTaxId ? { taxId: row.foreignTaxId } : {}),
    ...(row.foreignNoTaxIdReason
      ? { noTaxIdReason: row.foreignNoTaxIdReason as 'exempt' | 'not_required' }
      : {}),
    country: row.foreignCountry,
    ...row.foreignAddress,
  };
}

const keyOf = (key: CustomerKey | string): CustomerKey =>
  typeof key === 'string' ? { taxId: key } : key;

function toCustomer(row: CustomerOrmEntity): SavedCustomer {
  return {
    id: row.id,
    taxId: row.taxId,
    foreign: toForeign(row),
    name: row.name,
    email: row.email,
    address: row.address ?? null,
    indIeDest: toIndIeDest(row.indIeDest),
    stateRegistration: row.stateRegistration ?? null,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** `%` and `_` typed by the user are searched literally. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

@Injectable()
export class TypeOrmCustomerDirectory extends CustomerDirectory {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    super();
  }

  /** Schema-qualified and quoted name of a table the entity metadata knows. */
  private table(name: string): string {
    const metadata = this.dataSource.entityMetadatas.find(
      (entity) => entity.tableName === name,
    );
    if (!metadata) throw new Error(`Table ${name} is not mapped`);
    return metadata.tablePath
      .split('.')
      .map((part) => `"${part}"`)
      .join('.');
  }

  private customers() {
    return this.dataSource.getRepository(CustomerOrmEntity);
  }

  async find(
    scope: CustomerScope,
    key: CustomerKey | string,
  ): Promise<SavedCustomer | null> {
    const row = await runWithTenant(scope.tenantId, () =>
      this.customers().findOne({ where: { ...scope, ...keyOf(key) } }),
    );
    return row ? toCustomer(row) : null;
  }

  async remember(
    scope: CustomerScope,
    customer: {
      taxId: string;
      name: string;
      email?: string | null;
    } & CustomerNfeData,
  ): Promise<void> {
    const repository = this.customers();
    // Schema-qualified and quoted, with an alias the conflict clause can refer to.
    const table = repository.metadata.tablePath
      .split('.')
      .map((part) => `"${part}"`)
      .join('.');
    await runWithTenant(scope.tenantId, () =>
      repository.query(
        `INSERT INTO ${table} AS saved (tenant_id, environment, tax_id, name, email, address, ind_ie_dest, state_registration)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
         ON CONFLICT (tenant_id, environment, tax_id) DO UPDATE SET
           name = COALESCE(NULLIF(btrim(saved.name), ''), EXCLUDED.name),
           email = COALESCE(NULLIF(btrim(saved.email), ''), NULLIF(btrim(EXCLUDED.email), '')),
           address = COALESCE(saved.address, EXCLUDED.address),
           ind_ie_dest = COALESCE(saved.ind_ie_dest, EXCLUDED.ind_ie_dest),
           state_registration = COALESCE(NULLIF(btrim(saved.state_registration), ''), EXCLUDED.state_registration),
           last_used_at = now(),
           updated_at = now()`,
        [
          scope.tenantId,
          scope.environment,
          customer.taxId,
          customer.name,
          customer.email ?? null,
          customer.address ? JSON.stringify(customer.address) : null,
          customer.indIeDest ?? null,
          customer.stateRegistration?.trim() || null,
        ],
      ),
    );
  }

  async addImported(
    scope: CustomerScope,
    customer: {
      taxId: string;
      name: string;
      email: string | null;
      usedAt: Date;
    },
  ): Promise<void> {
    await runWithTenant(scope.tenantId, () =>
      this.customers().query(
        `INSERT INTO ${this.table('customers')} AS saved (tenant_id, environment, tax_id, name, email, last_used_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, environment, tax_id) DO UPDATE SET
           last_used_at = EXCLUDED.last_used_at
         WHERE saved.last_used_at < EXCLUDED.last_used_at`,
        [
          scope.tenantId,
          scope.environment,
          customer.taxId,
          customer.name,
          customer.email,
          customer.usedAt,
        ],
      ),
    );
  }

  async rememberForeign(
    scope: CustomerScope,
    customer: { name: string; email?: string | null; foreign: ForeignCustomer },
  ): Promise<void> {
    const repository = this.customers();
    const table = repository.metadata.tablePath
      .split('.')
      .map((part) => `"${part}"`)
      .join('.');
    const { taxId, noTaxIdReason, country, ...address } = customer.foreign;
    // With a NIF the customer is the (country, NIF) pair; without one, the (country, name) pair.
    const conflict = taxId
      ? `(tenant_id, environment, foreign_country, foreign_tax_id) WHERE foreign_tax_id IS NOT NULL`
      : `(tenant_id, environment, foreign_country, (lower(btrim(name)))) WHERE tax_id IS NULL AND foreign_tax_id IS NULL`;
    await runWithTenant(scope.tenantId, () =>
      repository.query(
        `INSERT INTO ${table} AS saved (tenant_id, environment, name, email, foreign_country, foreign_tax_id, foreign_no_tax_id_reason, foreign_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT ${conflict} DO UPDATE SET
           name = COALESCE(NULLIF(btrim(saved.name), ''), EXCLUDED.name),
           email = COALESCE(NULLIF(btrim(saved.email), ''), NULLIF(btrim(EXCLUDED.email), '')),
           last_used_at = now(),
           updated_at = now()`,
        [
          scope.tenantId,
          scope.environment,
          customer.name,
          customer.email ?? null,
          country,
          taxId ?? null,
          taxId ? null : (noTaxIdReason ?? null),
          JSON.stringify(address),
        ],
      ),
    );
  }

  async list(
    scope: CustomerScope,
    filter: CustomerListFilter,
    page: { limit: number; offset: number },
  ): Promise<CustomerListResult> {
    return runWithTenant(scope.tenantId, async () => {
      const query = this.customers()
        .createQueryBuilder('c')
        .where(
          'c.tenantId = :tenantId AND c.environment = :environment',
          scope,
        );
      if (filter.companyId) {
        const invoices = this.table('nfse_invoices');
        const documents = this.table('nfe_documents');
        // The customers a company has billed: by document in its NFS-e and NF-e, by country and NIF (or name) abroad.
        // Each subquery is read once, and only inside the workspace and environment of the request.
        query.andWhere(
          `(c.tax_id IN (SELECT i.customer_snapshot->>'taxId' FROM ${invoices} i WHERE i.company_id = :companyId AND i.tenant_id = :tenantId AND i.environment = :environment)
            OR c.tax_id IN (SELECT d.recipient->>'taxId' FROM ${documents} d WHERE d.company_id = :companyId AND d.tenant_id = :tenantId AND d.environment = :environment)
            OR (c.tax_id IS NULL AND EXISTS (
              SELECT 1 FROM ${invoices} f
              WHERE f.company_id = :companyId AND f.tenant_id = :tenantId AND f.environment = :environment
                AND f.customer_snapshot->'foreign'->>'country' = c.foreign_country
                AND ((c.foreign_tax_id IS NOT NULL AND f.customer_snapshot->'foreign'->>'taxId' = c.foreign_tax_id)
                  OR (c.foreign_tax_id IS NULL AND lower(btrim(f.customer_snapshot->>'name')) = lower(btrim(c.name)))))))`,
          { companyId: filter.companyId },
        );
      }
      const search = filter.search?.trim();
      if (search) {
        const digits = search.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
        query.andWhere(
          digits
            ? `(c.name ILIKE :name ESCAPE '\\' OR c.taxId LIKE :taxId ESCAPE '\\' OR UPPER(c.foreignTaxId) LIKE :taxId ESCAPE '\\')`
            : `c.name ILIKE :name ESCAPE '\\'`,
          {
            name: `%${escapeLike(search)}%`,
            taxId: `${escapeLike(digits)}%`,
          },
        );
      }
      const [rows, total] = await query
        .orderBy('c.lastUsedAt', 'DESC')
        .addOrderBy('c.taxId', 'ASC')
        .addOrderBy('c.name', 'ASC')
        .offset(page.offset)
        .limit(page.limit)
        .getManyAndCount();
      return { items: rows.map(toCustomer), total };
    });
  }

  async update(
    scope: CustomerScope,
    key: CustomerKey | string,
    change: { name?: string; email?: string | null } & CustomerNfeData,
  ): Promise<SavedCustomer | null> {
    return runWithTenant(scope.tenantId, async () => {
      const customers = this.customers();
      const where = { ...scope, ...keyOf(key) };
      const row = await customers.findOne({ where });
      if (!row) return null;
      const patch: QueryDeepPartialEntity<CustomerOrmEntity> = {
        updatedAt: new Date(),
      };
      if (change.name !== undefined) patch.name = change.name;
      if (change.email !== undefined) patch.email = change.email;
      if (change.address !== undefined) patch.address = change.address;
      if (change.indIeDest !== undefined) patch.indIeDest = change.indIeDest;
      if (change.stateRegistration !== undefined)
        patch.stateRegistration = change.stateRegistration;
      try {
        await customers.update(where, patch);
      } catch (error) {
        if (
          error instanceof QueryFailedError &&
          (error.driverError as { code?: string } | undefined)?.code === '23505'
        )
          throw new CustomerAlreadyExistsError();
        throw error;
      }
      return toCustomer(await customers.findOneByOrFail(where));
    });
  }

  async remove(
    scope: CustomerScope,
    key: CustomerKey | string,
  ): Promise<boolean> {
    const result = await runWithTenant(scope.tenantId, () =>
      this.customers().delete({ ...scope, ...keyOf(key) }),
    );
    return (result.affected ?? 0) > 0;
  }
}
