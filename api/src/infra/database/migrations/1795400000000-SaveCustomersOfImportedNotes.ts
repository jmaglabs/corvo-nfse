import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Notes imported from the portal did not save their customer, so a company with only imported notes
 * had an empty customer list. Saves the customers of the notes already imported, one per CPF/CNPJ in
 * each workspace and environment, with the data of the newest note. A customer already saved is left
 * exactly as it is. The rules (document, name, e-mail) are the ones of `CustomerRecorder.rememberImported`.
 * Both tables are FORCE ROW LEVEL SECURITY, so it runs in system context.
 */
export class SaveCustomersOfImportedNotes1795400000000 implements MigrationInterface {
  private schema(runner: QueryRunner): string {
    const options = runner.connection.options;
    return runner.connection.driver.escape(
      'schema' in options ? (options.schema ?? 'corvo') : 'corvo',
    );
  }

  async up(runner: QueryRunner): Promise<void> {
    const s = this.schema(runner);
    await runner.query(`SELECT set_config('app.system_context', 'on', false)`);
    await runner.query(`INSERT INTO ${s}.customers (tenant_id, environment, tax_id, name, email, last_used_at)
      SELECT DISTINCT ON (n.tenant_id, n.environment, n.tax_id)
        n.tenant_id, n.environment, n.tax_id, n.name,
        CASE WHEN length(n.email) BETWEEN 1 AND 255 THEN n.email END,
        n.used_at
      FROM (
        SELECT i.id, i.tenant_id, i.environment,
          i.customer_snapshot->>'taxId' AS tax_id,
          btrim(i.customer_snapshot->>'name') AS name,
          btrim(i.customer_snapshot->>'email') AS email,
          COALESCE(i.issued_at, i.created_at) AS used_at
        FROM ${s}.nfse_invoices i
        WHERE i.idempotency_key LIKE 'external:%'
      ) n
      WHERE n.tax_id ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'
        AND length(n.name) BETWEEN 1 AND 300
        AND n.name <> 'Consumidor'
      ORDER BY n.tenant_id, n.environment, n.tax_id, n.used_at DESC, n.id
      ON CONFLICT (tenant_id, environment, tax_id) DO NOTHING`);
    await runner.query(`SELECT set_config('app.system_context', 'off', false)`);
  }

  /**
   * Removes only customers that came from an imported note and nobody touched since: an issue through
   * Corvo or an edit changes `updated_at`, and only an imported customer was last used before it was saved.
   */
  async down(runner: QueryRunner): Promise<void> {
    const s = this.schema(runner);
    await runner.query(`SELECT set_config('app.system_context', 'on', false)`);
    await runner.query(`DELETE FROM ${s}.customers c
      WHERE c.updated_at = c.created_at
        AND c.last_used_at < c.created_at
        AND EXISTS (
          SELECT 1 FROM ${s}.nfse_invoices i
          WHERE i.tenant_id = c.tenant_id AND i.environment = c.environment
            AND i.customer_snapshot->>'taxId' = c.tax_id
            AND i.idempotency_key LIKE 'external:%')`);
    await runner.query(`SELECT set_config('app.system_context', 'off', false)`);
  }
}
