import createMiddleware from "next-intl/middleware";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { PUBLISHED_DOC_SLUGS } from "./lib/docs/slugs";

const handleI18nRouting = createMiddleware(routing);

/**
 * This is a private instance: there are no public pages. The app screens below ask for a
 * login on their own, and so does the API manual (/pt/docs, /en/docs).
 */
const APP_PATHS = new Set(["/login", "/mcp/authorize", "/accept-invite", "/unsubscribe"]);

/** Only a locale we serve is accepted (cookie or path); anything else is the default. */
export function resolveLocale(value: string | null | undefined): (typeof routing.locales)[number] {
  return (routing.locales as readonly string[]).includes(value ?? "")
    ? (value as (typeof routing.locales)[number])
    : routing.defaultLocale;
}

/** Missing page: rewrite to a path with no route, so Next renders the not-found page with a real 404 status. */
const notFound = (request: NextRequest, locale: string) =>
  NextResponse.rewrite(new URL(`/${resolveLocale(locale)}/__not-found`, request.url));

/** Same host and query string, new path. */
function redirectTo(request: NextRequest, pathname: string) {
  const target = new URL(request.url);
  target.pathname = pathname;
  target.hash = "";
  return NextResponse.redirect(target, 307);
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const bare = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  const pathLocale = bare.match(/^\/(en|pt)(?=\/|$)/)?.[1];
  const locale = resolveLocale(pathLocale ?? request.cookies.get("NEXT_LOCALE")?.value);

  // The entry point is the login screen, which sends a signed-in user on to the dashboard.
  if (bare === "/" || bare === `/${pathLocale}` || bare === "/signup") return redirectTo(request, "/login");

  const docs = bare.match(/^(?:\/(?:en|pt))?\/docs(?:\/(.*))?$/);
  if (docs) {
    const slug = docs[1];
    if (slug && !PUBLISHED_DOC_SLUGS.has(slug)) return notFound(request, locale);
    const target = slug ? `/${locale}/docs/${slug}` : `/${locale}/docs`;
    return target === pathname ? handleI18nRouting(request) : redirectTo(request, target);
  }

  if (APP_PATHS.has(bare) || bare === "/app" || bare.startsWith("/app/")) {
    return bare === pathname ? NextResponse.next() : redirectTo(request, bare);
  }

  return notFound(request, locale);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api|.*\\..*$).*)"],
};
