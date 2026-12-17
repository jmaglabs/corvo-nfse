"use client";

import { useEffect, useState } from "react";
import { integrations, type IntegrationSale } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/**
 * The sales of every integration that wait for the client (no invoice yet), for the current environment.
 * With a company, only the sales of the integrations connected to that company: inside a company's environment
 * nothing of another company is shown.
 */
export function usePendingSales(enabled = true, companyId?: string): { sales: IntegrationSale[]; loading: boolean; failed: boolean } {
  const { fiscalEnvironment, tenantId, can } = useAuth();
  const allowed = enabled && can("integrations.view");
  const scope = `${tenantId}:${fiscalEnvironment}:${companyId ?? ""}`;
  const [state, setState] = useState<{ scope: string; sales: IntegrationSale[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (!allowed || !tenantId) return;
    let alive = true;
    const read = companyId
      ? Promise.all([integrations.pending(fiscalEnvironment), integrations.list()]).then(([sales, connections]) => {
          const mine = new Set(connections.filter((connection) => connection.companyId === companyId).map((connection) => connection.id));
          return sales.filter((sale) => sale.connectionId !== undefined && mine.has(sale.connectionId));
        })
      : integrations.pending(fiscalEnvironment);
    read
      .then((sales) => { if (alive) setState({ scope, sales, failed: false }); })
      .catch(() => { if (alive) setState({ scope, sales: [], failed: true }); });
    return () => { alive = false; };
  }, [allowed, tenantId, fiscalEnvironment, scope, companyId]);

  if (!allowed) return { sales: [], loading: false, failed: false };
  const current = state?.scope === scope ? state : null;
  return { sales: current?.sales ?? [], loading: current === null, failed: current?.failed ?? false };
}
