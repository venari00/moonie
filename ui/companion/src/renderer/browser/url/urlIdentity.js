// Preserve escapes in URLs. Decode query text only for recognized search engines or saved search terms.

export function webHostOf(url) {
  try {
    // A hostname containing %20 can be a saved search term. Do not display it as a host.
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && /\s/.test(String(url).split(/[/?#]/,1)[0])) return "";
    const withScheme = /^[a-z]+:\/\//i.test(url) ? url : `https://${url}`;
    return new URL(withScheme).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isAuthFlowUrl(url) {
  const t = String(url || "");
  if (!/^https?:\/\//i.test(t)) return false;
  try {
    const u = new URL(t);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    const params = u.searchParams;
    if (/^(accounts?|login|signin|sign-in|auth|sso|idp?|oauth)\./.test(host)) return true;
    if (/(^|\/)(signin|sign-in|login|log-in|logout|oauth2?|openid|sso|saml2?)(\/|$)/.test(path))
      return true;
    if (/\/auth\//.test(path)) return true;
    if (params.get("redirect_uri") || params.get("SAMLRequest")) return true;
    if (params.get("client_id") && (params.get("response_type") || params.get("scope")))
      return true;
    return false;
  } catch {
    return false;
  }
}

export function decodeUrlForDisplay(url) {
  const t = String(url || "");
  if (!/%[0-9a-fA-F]{2}/.test(t)) return t;
  try {
    const decoded = decodeURIComponent(t);
    return /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(decoded) ? t : decoded;
  } catch {
    return t;
  }
}

export function fixBareEncodedQuery(value) {
  // Decode a schemeless saved query such as "google%20sign%20in". Keep escapes in actual URLs.
  const t = String(value || "");
  if (!t || /^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  if (!/%[0-9a-fA-F]{2}/.test(t)) return t;
  return decodeUrlForDisplay(t);
}

const WEB_SEARCH_RESULTS_RE = /^https?:\/\/(?:www\.)?(?:duckduckgo\.com\/|google\.[a-z.]+\/search|bing\.com\/search|search\.brave\.com\/search|ecosia\.org\/search|startpage\.com\/(?:sp\/)?search|search\.yahoo\.com\/search|yandex\.[a-z.]+\/search)/i;
export function webSearchQueryOf(url) {
  const u = String(url || "");
  if (!WEB_SEARCH_RESULTS_RE.test(u)) return "";
  try {
    const sp = new URL(u).searchParams; // .get() percent-decodes and treats + as space
    return String(sp.get("q") || sp.get("text") || sp.get("p") || "").trim();
  } catch {
    return "";
  }
}
