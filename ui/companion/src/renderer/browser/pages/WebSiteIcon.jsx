
import { useEffect, useMemo, useState } from "react";
import { internalPageName } from "../../../utils/internalUrl.mjs";
import { FolderIcon, GlobeIcon, HistoryIcon, KeyIcon, NotesIcon, ShieldIcon, SettingsGearIcon } from "../chrome/BrowserIcons";
import companionMark from "../../../../public/companion-mark.svg";
import { webHostOf } from "../url/urlIdentity";
import { useSiteIcon } from "./siteIconSource";

// Use a local monogram when no site icon is available. Keep the icon box the same size.
const pageGlyphs = {notes: NotesIcon, filesystem: FolderIcon, files: FolderIcon, history: HistoryIcon,
  passwords: KeyIcon, authenticator: ShieldIcon, extensions: SettingsGearIcon, settings: SettingsGearIcon};

export function WebSiteIcon({ url, label, small = false, favicon, fallbackWhileLoading = false, globeFallback = false }) {
  const host = webHostOf(url) || "";
  // Accept only bounded, embedded bitmap data here; resolve other icons separately.
  const bitmap = typeof favicon === "string" && favicon.length <= 131072 &&
    /^data:image\/(?:png|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i.test(favicon) ? favicon : "";
  const [failed, setFailed] = useState(false);
  const [failedBitmap, setFailedBitmap] = useState("");
  const [loadedSource, setLoadedSource] = useState("");
  const page = /^companion:/i.test(url) ? internalPageName(url) : "";
  const bitmapUsable = !!bitmap && failedBitmap !== bitmap;
  const resolved = useSiteIcon(host, !page && !bitmapUsable && !/^companion:/i.test(String(url)));
  useEffect(() => {
    setFailed(false);
  }, [host, resolved?.src]);
  const letter = ((label || host || "?").trim().charAt(0) || "?").toUpperCase();
  const hue = useMemo(() => {
    let h = 0;
    for (let i = 0; i < host.length; i += 1) h = (h * 31 + host.charCodeAt(i)) % 360;
    return h;
  }, [host]);
  const cls = `local-webtab-favicon${small ? " sm" : ""}`;
  const fallback = globeFallback ? <span className={cls + ' page-glyph'} aria-hidden="true"><GlobeIcon size={small ? 13 : 18}/></span> :
    <span className={`${cls} mono`} style={{ background: `linear-gradient(135deg, hsl(${hue} 62% 40%), hsl(${(hue + 36) % 360} 60% 26%))` }}>{letter}</span>;
  function renderImage(src, props) {
    if(!fallbackWhileLoading)return <img {...props} className={cls} data-site-image="" alt="" src={src}/>;
    const pending=loadedSource!==src;
    // Show the fallback until the replacement image finishes loading.
    return <>{pending&&fallback}<img {...props} key={src} className={cls} data-site-image="" alt="" src={src}
      loading="eager" style={pending?{visibility:'hidden',position:'absolute'}:undefined} onLoad={()=>setLoadedSource(src)}/></>;
  }
  if (page) {
    if (page === "app" || page === "newtab" || page === "assistant") return <img className={cls} src={companionMark} alt="" />;
    const Glyph = pageGlyphs[page] || GlobeIcon;
    return <span className={cls + " page-glyph"} aria-hidden="true"><Glyph size={small ? 13 : 18} /></span>;
  }
  if (bitmapUsable) return renderImage(bitmap,{onError:()=>setFailedBitmap(bitmap)});
  if (!host || failed || /^companion:/i.test(String(url))) return fallback;
  if (!resolved) return fallbackWhileLoading ? fallback : <span className={cls} aria-hidden="true"/>;
  if (!resolved.src) return fallback;
  return renderImage(resolved.src,{loading:'lazy',referrerPolicy:'no-referrer',onError:()=>setFailed(true)});
}
