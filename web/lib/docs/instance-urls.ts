/**
 * The manual is written with corvo.tech addresses; this shows the ones of the running installation.
 * The content is plain data, so a JSON round trip reaches every string.
 */
export function withInstanceUrls<T>(content: T, apiOrigin: string, appOrigin: string): T {
  return JSON.parse(
    JSON.stringify(content)
      .replaceAll("https://api.corvo.tech", apiOrigin)
      .replaceAll("https://www.corvo.tech", appOrigin),
  ) as T;
}
