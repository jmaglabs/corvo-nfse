import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Which invoices each company issues: NFS-e (service) and NF-e/NFC-e (product). It drives what the
 * company screens show. Both default to true, so existing companies keep everything they had.
 */
export class AddCompanyNoteTypes1795100000000 implements MigrationInterface {
  private schema(runner: QueryRunner): string {
    const options = runner.connection.options;
    return runner.connection.driver.escape(
      'schema' in options ? (options.schema ?? 'corvo') : 'corvo',
    );
  }

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.nfse_companies
         ADD COLUMN IF NOT EXISTS issues_nfse boolean NOT NULL DEFAULT true,
         ADD COLUMN IF NOT EXISTS issues_nfe boolean NOT NULL DEFAULT true`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.nfse_companies
         DROP COLUMN IF EXISTS issues_nfse,
         DROP COLUMN IF EXISTS issues_nfe`,
    );
  }
}
