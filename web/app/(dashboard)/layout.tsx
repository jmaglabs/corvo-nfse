import { cookies, headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { Providers } from "../providers";
import { ToastProvider } from "@/components/ui/toast";
import { DeploymentConfigProvider } from "@/lib/deployment-config-context";
import { fetchDeploymentConfig } from "@/lib/deployment-config";
import { SupportContactsProvider } from "@/lib/support-contacts-context";
import { readSupportContacts } from "@/lib/support-contacts";
import { rootMetadata, rootViewport } from "@/lib/root-metadata";
import "../globals.css";

export const metadata = rootMetadata;
export const viewport = rootViewport;

/**
 * Root layout for the dashboard, login and agent consent screens. These pages
 * have no locale in the URL, so the language comes from the NEXT_LOCALE cookie or,
 * on a first visit, from the browser (Portuguese unless it asks for English first).
 * The API manual lives under app/[locale] with its own root layout.
 */
export default async function DashboardRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const saved = cookieStore.get("NEXT_LOCALE")?.value;
  const preferred = saved ?? (await headers()).get("accept-language") ?? "";
  const locale = preferred.toLowerCase().startsWith("en") ? "en" : "pt";
  const config = await fetchDeploymentConfig();
  // Read on every request so the owner can change the contacts without a rebuild.
  const support = readSupportContacts();
  const messages = (await import(`../../messages/${locale}.json`)).default;

  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider messages={messages} locale={locale}>
            <Providers>
            <DeploymentConfigProvider config={config}>
              <SupportContactsProvider contacts={support}>
                <ToastProvider>{children}</ToastProvider>
              </SupportContactsProvider>
            </DeploymentConfigProvider>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
