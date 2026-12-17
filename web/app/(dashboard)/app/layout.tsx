"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@/lib/auth";
import { shouldResumeInvite } from "@/lib/invite-token";
import { Sidebar } from "@/components/dashboard/sidebar";
import { NoAccess } from "@/components/dashboard/no-access";
import { ProfileNamePrompt } from "@/components/profile/name-prompt";
import { canOpenPath, parentSection, permissionForPath } from "@/lib/route-permissions";
import { Topbar } from "@/components/dashboard/topbar";
import { CorvoLogo } from "@/components/ui/corvo-logo";
import { PortalStatusBanner } from "@/components/dashboard/portal-status-banner";
import { CompanyScopeProvider, useCompanyScope } from "@/lib/company-context";
import { parseCompanyPath } from "@/lib/company-scope";
import { CompanyBar, CompanyMissing } from "@/components/dashboard/company-bar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <CompanyScopeProvider pathname={pathname}><DashboardShell pathname={pathname}>{children}</DashboardShell></CompanyScopeProvider>;
}

function DashboardShell({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const router = useRouter();
  const t = useTranslations();
  const { isAuthenticated, isLoading, status, refreshSession, tenantId, can, fiscalEnvironment } = useAuth();
  const scope = useCompanyScope();

  // The drawer is tied to the path it was opened on, so navigating closes it
  // without needing an effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const sidebarOpen = openAt === pathname;
  const closeSidebar = () => setOpenAt(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const pathToPage: Record<string, string> = {
    "/app": t("Overview.title"),
    "/app/companies": t("Companies.title"),
    "/app/invoices": t("Invoices.title"),
    "/app/invoices/new": t("Invoices.newTitle"),
    "/app/nfe": t("Nfe.title"),
    "/app/nfe/new": t("Nfe.new.title"),
    "/app/nfe/number-gaps": t("Nfe.gaps.title"),
    "/app/customers": t("Customers.title"),
    "/app/products": t("Products.title"),
    "/app/integrations": t("Integrations.title"),
    "/app/schedules": t("Schedules.title"),
    "/app/webhooks": t("Webhooks.title"),
    "/app/api-keys": t("ApiKeys.title"),
    "/app/agents": t("Agents.title"),
    "/app/billing": t("Billing.title"),
    "/app/members": t("Members.title"),
    "/app/settings": t("Settings.title"),
    "/app/admin": t("Admin.title"),
    "/app/admin/users": `${t("Admin.title")} / ${t("Admin.users.title")}`,
    "/app/admin/attention": `${t("Admin.title")} / ${t("Admin.attention.title")}`,
    "/app/admin/audit": `${t("Admin.title")} / ${t("Admin.audit.title")}`,
  };
  // A page inside a section (a company, a note) shows the section it belongs to: the longest known prefix.
  // Inside a company the page is named like its old, company-less twin (`/app/companies/ID/invoices` is "Notas de serviço").
  const scoped = parseCompanyPath(pathname);
  const lookup = scoped ? (scoped.rest === "" || scoped.rest === "/settings" ? "" : `/app${scoped.rest}`) : pathname;
  const section = scoped && !lookup ? undefined : parentSection(lookup, Object.keys(pathToPage));
  const page =
    (scoped && scoped.rest === "" ? t("Sidebar.company.overview") : scoped && scoped.rest === "/settings" ? t("Sidebar.company.settings") : undefined) ??
    pathToPage[lookup] ??
    (section ? pathToPage[section] : undefined) ??
    (/^\/app\/admin\/users\/[^/]+$/.test(pathname) ? `${t("Admin.title")} / ${t("Admin.detail.title")}` : t("Dashboard.overview"));

  // Browser tab title follows the page.
  useEffect(() => {
    document.title = `${page} | ${t("Common.brand")}`;
  }, [page, t]);

  // Companies and invoices belong to one fiscal environment. A detail page for
  // an ID from the other environment would 404, so go back to its list.
  useEffect(() => {
    const onEnvironmentChange = () => {
      const path = window.location.pathname;
      // Every page of a company belongs to one fiscal environment: in the other one the company does not exist.
      if (parseCompanyPath(path)) router.replace("/app/companies");
    };
    window.addEventListener("fiscal-environment-change", onEnvironmentChange);
    return () => window.removeEventListener("fiscal-environment-change", onEnvironmentChange);
  }, [router]);

  // Auth gate
  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  // Signed in without coming back to the invitation page (e.g. a social sign-in): finish accepting it.
  useEffect(() => {
    if (status === "authenticated" && shouldResumeInvite()) router.replace("/accept-invite");
  }, [status, router]);

  // Drawer: Escape closes, body scroll locks, focus moves in and back out.
  useEffect(() => {
    if (!sidebarOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenAt(null);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      opener?.focus?.();
    };
  }, [sidebarOpen]);

  if (status === "error") return <div className="flex min-h-dvh flex-col items-center justify-center gap-4"><p role="alert">{t("Session.unavailable")}</p><button className="btn btn-secondary" onClick={() => void refreshSession()}>{t("Session.retry")}</button></div>;
  if (isLoading || !isAuthenticated) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg text-[14px] text-text-3"
      >
        <CorvoLogo size={22} variant="green" />
        <span>{t("Common.loading")}</span>
      </div>
    );
  }

  const permission = permissionForPath(pathname);
  return (
    <div key={tenantId} className="flex min-h-dvh flex-row bg-bg font-sans text-text">
      {/* Mobile scrim */}
      {sidebarOpen && (
        <div aria-hidden className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={closeSidebar} />
      )}

      <ProfileNamePrompt />

      <Sidebar activePath={pathname} open={sidebarOpen} onClose={closeSidebar} closeButtonRef={closeButtonRef} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar page={page} menuOpen={sidebarOpen} onMenuToggle={() => setOpenAt(pathname)} />
        <main
          id="main"
          tabIndex={-1}
          className="relative flex-1 outline-none"
        >
          <div className="mx-auto w-full max-w-[1120px] px-4 py-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-8 lg:py-10">
            {can("nfse.invoices.view") && <PortalStatusBanner environment={`${tenantId}:${fiscalEnvironment}`} />}
            {scope.status !== "none" && <CompanyBar scope={scope} />}
            <div key={`${tenantId}:${fiscalEnvironment}:${permission ?? "overview"}`}>{!canOpenPath(pathname, can) ? <NoAccess /> : scope.status === "missing" ? <CompanyMissing /> : children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
