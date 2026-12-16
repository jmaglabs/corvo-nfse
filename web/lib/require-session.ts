import { redirect } from "next/navigation";
import { readServerSession } from "./server-session";

/** Sends anyone without a session to the login screen, which brings them back to `path`. */
export async function requireSession(path: string): Promise<void> {
  if (!(await readServerSession())) redirect(`/login?mode=login&next=${encodeURIComponent(path)}`);
}
