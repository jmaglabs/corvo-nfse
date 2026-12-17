/** How the import of notes issued outside Corvo is going for one company, as the API answers it. */
export interface ExternalImport {
  /** False in the test environment: the national portal only has real notes. */
  available: boolean;
  enabled: boolean;
  /** First day (YYYY-MM-DD, Brasília) whose notes are imported. */
  from: string | null;
  certificateReady: boolean;
  lastRunAt: string | null;
  lastError: string | null;
  imported: number;
  pending: number;
}
