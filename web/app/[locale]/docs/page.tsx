import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { DocBlocks } from "@/components/docs/doc-blocks";
import { DocsHeader } from "@/components/docs/docs-header";
import { apiOrigin, fetchDeploymentConfig } from "@/lib/deployment-config";
import { withInstanceUrls } from "@/lib/docs/instance-urls";
import { getDocsTree } from "@/lib/docs/registry";
import { requireSession } from "@/lib/require-session";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === "en" ? "API documentation" : "Documentação da API" };
}

export default async function DocsHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireSession(`/${locale}/docs`);
  const tree = getDocsTree(locale);
  if (!tree) notFound();
  const blocks = withInstanceUrls(tree.home.blocks, apiOrigin(await fetchDeploymentConfig()), process.env.APP_ORIGIN ?? "");

  return (
    <>
      <DocsHeader
        locale={locale}
        slug={null}
        localeSwitch={tree.chrome.localeSwitch}
      />
      <h1 className="text-3xl font-semibold">{tree.home.title}</h1>
      {tree.home.description && (
        <p className="mt-3 max-w-2xl text-text-3">{tree.home.description}</p>
      )}
      <div className="mt-8">
        <DocBlocks blocks={blocks} copy={tree.chrome.copy} />
      </div>
    </>
  );
}
