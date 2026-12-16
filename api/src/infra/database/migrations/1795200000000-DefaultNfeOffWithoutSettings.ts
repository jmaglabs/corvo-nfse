import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `issues_nfe` was added as true for every existing company, so companies that never filled in any
 * NF-e data kept showing the NF-e card. Turns it off for them; the edit form turns it back on.
 * A company whose only invoice type is NF-e is left alone (one type must stay on).
 * Both tables are FORCE ROW LEVEL SECURITY, so the update runs in system context.
 */
export class DefaultNfeOffWithoutSettings1795200000000 implements MigrationInterface {
  private schema(runner: QueryRunner): string {
    const options = runner.connection.options;
    return runner.connection.driver.escape(
      'schema' in options ? (options.schema ?? 'corvo') : 'corvo',
    );
  }

  async up(runner: QueryRunner): Promise<void> {
    const s = this.schema(runner);
    await runner.query(`SELECT set_config('app.system_context', 'on', false)`);
    await runner.query(`UPDATE ${s}.nfse_companies c SET issues_nfe = false
      WHERE c.issues_nfe AND c.issues_nfse
        AND NOT EXISTS (SELECT 1 FROM ${s}.company_nfe_settings n WHERE n.company_id = c.id)`);
    await runner.query(`SELECT set_config('app.system_context', 'off', false)`);
  }

  /** Data only: which companies had it on before is not kept, and the column goes with its own migration. */
  async down(): Promise<void> {}
}
