// These aliases distinguish internal addresses from Chromium pages. They do not register a new protocol.
export const chromiumPages = new Set(['settings', 'extensions', 'downloads', 'bookmarks',
  'history', 'reading-list', 'version', 'flags', 'inspect']);
export function chromiumAlias(value) {
  if (!/^(?:chrome|companion):\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port) return value;
    const native = url.protocol === 'chrome:';
    const alias = url.protocol === 'companion:' && url.hostname === 'chromium';
    if (!native && !alias) return value;
    const parts = alias ? url.pathname.slice(1).split('/') : [url.hostname, ...url.pathname.slice(1).split('/')];
    const [page, section] = parts;
    if (native && ['newtab','new-tab-page'].includes(page) && !section)
      return 'companion://newtab';
    if (['passwords', 'password-manager'].includes(page) || page === 'settings' && section === 'passwords')
      return 'companion://passwords';
    if (!chromiumPages.has(page)) return value;
    const tail = parts.slice(1).join('/');
    return 'companion://chromium/' + page + (tail ? '/' + tail : '') + url.search + url.hash;
  } catch { return value; }
}
