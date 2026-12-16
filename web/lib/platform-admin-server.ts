import { readServerSession } from "./server-session";

/** True only when the current cookie session belongs to a platform admin. */
export async function isPlatformAdminOnServer(): Promise<boolean> {
  return (await readServerSession())?.isPlatformAdmin === true;
}
