import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Account approval: `auth_users.signup_approval` is `pending` while a new account waits for a
 * platform admin and `rejected` when refused. NULL means approved, so every existing account keeps
 * signing in. `auth_users` is a global table with no row policy.
 */
export class AddAuthUserSignupApproval1795000000000 implements MigrationInterface {
  private schema(runner: QueryRunner): string {
    const options = runner.connection.options;
    return runner.connection.driver.escape(
      'schema' in options ? (options.schema ?? 'corvo') : 'corvo',
    );
  }

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.auth_users ADD COLUMN IF NOT EXISTS signup_approval text`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE ${this.schema(runner)}.auth_users DROP COLUMN IF EXISTS signup_approval`,
    );
  }
}
