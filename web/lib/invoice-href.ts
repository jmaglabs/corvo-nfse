import type { Invoice } from "./types";
import { companyHref } from "./company-scope";

/** The detail page of a note, inside the company that issued it: NFS-e under /invoices, NF-e and NFC-e under /nfe. */
export const invoiceHref = (invoice: Pick<Invoice, "id" | "type" | "companyId">) =>
  companyHref(invoice.companyId, `/${invoice.type === "nfe" || invoice.type === "nfce" ? "nfe" : "invoices"}/${invoice.id}`);
