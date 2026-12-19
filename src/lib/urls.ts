export function getCanonicalURL(url: URL, site: URL | undefined): URL {
  const pathname = url.pathname.replace(/(.)\/+$/, "$1");
  return new URL(pathname, site ?? url);
}
