import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Import of notes issued outside Corvo: the date a company asked to start importing from. Null means
 * off. The notes themselves are read from the portal feed the sync already stores.
 */
export class AddExternalImportToPortalSyncCursors1795300000000 implements MigrationInterface {
  private schema(runner: QueryRunner): string {
    const options = runner.connection.options;
    return runner.connection.driver.escape(
      'schema' in options ? (options.schema ?? 'corvo') : 'corvo',
    );
  }

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.portal_sync_cursors ADD COLUMN IF NOT EXISTS external_import_from date`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.portal_sync_cursors DROP COLUMN IF EXISTS external_import_from`,
    );
  }
}
