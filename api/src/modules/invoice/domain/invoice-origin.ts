/**
 * Where an invoice came from. The invoice stores no origin column: it is read from the
 * idempotency key Corvo itself writes (`integ_`, `schedule:`, `import:`, `external:`) and from the
 * `dashboard-` reference the web app sends. Everything else was sent by a client.
 */
export const INVOICE_ORIGINS = [
  'dashboard',
  'api',
  'integration',
  'schedule',
  'import',
  'external',
] as const;
export type InvoiceOrigin = (typeof INVOICE_ORIGINS)[number];

export const ORIGIN_KEY_PREFIX = {
  integration: 'integ_',
  schedule: 'schedule:',
  import: 'import:',
  /** Notes issued outside Corvo and read from the national portal: `external:<access key>`. */
  external: 'external:',
} as const;
export const DASHBOARD_REFERENCE_PREFIX = 'dashboard-';

export function originOf(invoice: {
  idempotencyKey?: string | null;
  externalId?: string | null;
}): InvoiceOrigin {
  const key = invoice.idempotencyKey ?? '';
  if (key.startsWith(ORIGIN_KEY_PREFIX.integration)) return 'integration';
  if (key.startsWith(ORIGIN_KEY_PREFIX.schedule)) return 'schedule';
  if (key.startsWith(ORIGIN_KEY_PREFIX.import)) return 'import';
  if (key.startsWith(ORIGIN_KEY_PREFIX.external)) return 'external';
  if (invoice.externalId?.startsWith(DASHBOARD_REFERENCE_PREFIX))
    return 'dashboard';
  return 'api';
}
