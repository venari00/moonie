import {chromiumAlias} from './chromiumUrls.mjs';
export function canonicalInternalUrl(value) {
 const text=chromiumAlias(String(value||''));
 if(/^companion:newtab$/i.test(text))return 'companion://newtab';
 return text.replace(/^companion:\/\/([^/?#]+)/i,(_match,host)=>'companion://'+host.toLowerCase());
}
export function internalPageName(value) {
 try{const url=new URL(canonicalInternalUrl(value));return url.protocol==='companion:'&&!url.username&&!url.password&&!url.port&&['','/'].includes(url.pathname)?url.hostname:'';}catch{return '';}
}
