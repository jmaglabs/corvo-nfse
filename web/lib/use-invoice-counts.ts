"use client";
import { useCallback, useEffect, useState } from "react";
import { invoices, type InvoiceCounts } from "./api";
import type { InvoiceOriginKind } from "./invoice-origin";

/** Totals per status over every note of the company. `counts` is null while loading and when the read fails: no number is better than a wrong one. */
export function useInvoiceCounts(companyId: string, origin: InvoiceOriginKind | "") {
  const [counts, setCounts] = useState<InvoiceCounts | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCounts(null);
    invoices.counts({ companyId, ...(origin ? { origin } : {}) }, abort.signal)
      .then((next) => { if (!abort.signal.aborted) setCounts(next); })
      .catch(() => undefined);
    return () => abort.abort();
  }, [companyId, origin, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { counts, reload };
}
