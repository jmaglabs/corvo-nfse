import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { Providers } from "../providers";
import { ToastProvider } from "@/components/ui/toast";
import { pickClientMessages } from "@/lib/client-messages";
import { rootMetadata, rootViewport } from "@/lib/root-metadata";
import "../globals.css";

export const viewport = rootViewport;
export const metadata = rootMetadata;
/** The manual needs a session: render on every request, never from a shared cache. */
export const dynamic = "force-dynamic";

/** Root layout for the API manual (app/[locale]/docs). */
export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  // Only what client components read; the rest stays on the server.
  const messages = pickClientMessages(await getMessages());

  return (
    <html lang={locale === "pt" ? "pt-BR" : "en"} className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider messages={messages} locale={locale}>
          <Providers>
            <ToastProvider>{children}</ToastProvider>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
