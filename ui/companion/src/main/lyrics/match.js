'use strict';
const {createHash}=require('node:crypto');
// Release and credit decorations that differ between Spotify and LRCLIB.
const QUALIFIER='(?:\\d{4}\\s+)?(?:digital(?:ly)?\\s+)?(?:remaster(?:ed)?|re-?recorded|live|mono|stereo|single|radio|edit|version|mix|remix|acoustic|demo|bonus|deluxe|explicit|clean|extended|original|anniversary|edition)\\b';
const BRACKETED_CREDIT=/\s*[([](?:feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]/gi;
const BRACKETED_RELEASE=new RegExp('\\s*[([][^)\\]]*\\b'+QUALIFIER+'[^)\\]]*[)\\]]','gi');
const DASHED_RELEASE=new RegExp('\\s+[-–—]\\s+(?:[^-–—]*\\s)?'+QUALIFIER+'.*$','i');
const DASHED_CREDIT=/\s+[-–—]?\s*(?:feat\.?|ft\.?|featuring)\s.*$/i;

function fold(value){
 return String(value||'').normalize('NFKC').toLocaleLowerCase('en-US').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}
function normalizeTitle(value){
 let text=String(value||'').normalize('NFKC');
 for(const pattern of [BRACKETED_CREDIT,BRACKETED_RELEASE,DASHED_RELEASE,DASHED_CREDIT])text=text.replace(pattern,'');
 return fold(text)||fold(value);
}
function normalizeArtist(value){return fold(value);}
// Spotify separates credited artists with commas.
function primaryArtist(value){return fold(String(value||'').split(/\s*(?:,|;|\/|\s&\s|\sx\s|\sfeat\.?\s|\sft\.?\s|\sfeaturing\s|\swith\s)\s*/i)[0]);}
function contains(a,b){return !!a&&!!b&&(a===b||a.length>=3&&b.includes(a)||b.length>=3&&a.includes(b));}
function titlesMatch(a,b){return contains(normalizeTitle(a),normalizeTitle(b));}
function artistsMatch(a,b){const x=primaryArtist(a),y=primaryArtist(b);return contains(x,y)||contains(x,normalizeArtist(b))||contains(normalizeArtist(a),y);}
function trackKey({artist,title,duration}){
 const seconds=Number.isFinite(duration)&&duration>0?Math.round(duration):0;
 return createHash('sha256').update(['lrclib-v2',normalizeArtist(artist),normalizeTitle(title),seconds].join('\u0001')).digest('hex').slice(0,40);
}
function hasLyrics(row){return typeof row?.syncedLyrics==='string'&&row.syncedLyrics.trim()||typeof row?.plainLyrics==='string'&&row.plainLyrics.trim()||row?.instrumental===true;}
// Search by title and first artist. If duration is known, allow a three-second difference. Prefer an exact
// normalized title, then synchronized lyrics, then the nearest duration.
function pickSearchResult(results,{title,artist,duration}){
 if(!Array.isArray(results))return null;
 const known=Number.isFinite(duration)&&duration>0,wanted=normalizeTitle(title);
 const rank=row=>[normalizeTitle(row.trackName)===wanted?0:1,typeof row.syncedLyrics==='string'&&row.syncedLyrics.trim()?0:typeof row.plainLyrics==='string'&&row.plainLyrics.trim()?1:2,known?Math.abs(row.duration-duration):0];
 const candidates=results.slice(0,50).filter(row=>row&&typeof row.trackName==='string'&&typeof row.artistName==='string'&&hasLyrics(row)&&
  (!known||Number.isFinite(row.duration)&&Math.abs(row.duration-duration)<=3)&&titlesMatch(row.trackName,title)&&artistsMatch(row.artistName,artist));
 candidates.sort((a,b)=>{const x=rank(a),y=rank(b);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];});
 return candidates[0]||null;
}
module.exports={normalizeTitle,normalizeArtist,primaryArtist,titlesMatch,artistsMatch,trackKey,pickSearchResult};
