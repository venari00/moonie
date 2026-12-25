// A title or album alone does not certify a genre. Prefer an explicit genre when the source provides one.
const films=new Map([
  ['horror','hide'],['thriller','hide'],['romance','bashful'],['action','shades'],['documentary','study'],
  ['scifi','stargaze'],['talk','podcast'],['film','popcorn']
]);
export function filmReaction(source){
  return source?.id==='app:player'?films.get(source.film):undefined;
}

// Prefer an explicit style in the title to a compilation album. Do not infer genre from the artist, site or
// listening history.
const metal=/(?<![\p{L}\p{N}])(?:(?:death|heavy|black|power|thrash|industrial|nu|symphonic|doom|speed|progressive) metal|metal|thrash|hard rock|headbang(?:ing)?|metalcore|deathcore|djent)(?![\p{L}\p{N}])|металл/u;
const triple=/(?<![\p{L}\p{N}])(?:waltz|walzer|vals vien[eé]s|valse|k[eé]ring[őo]|вальс)(?![\p{L}\p{N}])/u;
const classical=/(?<![\p{L}\p{N}])(classical|symphony|concerto|sonata|orchestra|nocturne|sinfonía|sinfonia|ópera|opera|baroque|philharmonic|filharmonikus)(?![\p{L}\p{N}])|оркестр|соната|симфон|классическ/u;
const jazz=/(?<![\p{L}\p{N}])(jazz|saxophone|bossa nova|bebop|smooth jazz|big band|swing band)(?![\p{L}\p{N}])|джаз/u;
const rap=/(?<![\p{L}\p{N}])(hip[- ]?hop|rap|freestyle|trap beat|boom bap|trap mix)(?![\p{L}\p{N}])|рэп/u;
const sad=/(?<![\p{L}\p{N}])(heartbreak|sad songs?|sad music|melancholy|rainy day|música triste|szomorú)(?![\p{L}\p{N}])|грустная музыка/u;
const bass=/(?<![\p{L}\p{N}])(bass boosted|heavy bass|sub ?bass|dubstep|drum\s*(?:and|&|'n')\s*bass|d&?b mix|dnb|riddim)(?![\p{L}\p{N}])/u;
const gentle=/(?<![\p{L}\p{N}])(piano|ballad|lullaby|lo[- ]?fi|acoustic|chill|ambient|downtempo|dream pop|slow jam)(?![\p{L}\p{N}])/u;
const fast=/(?<![\p{L}\p{N}])(rock|punk|hardstyle|techno|edm|hyperpop|dance mix|breakcore|trance|eurodance|rave|house mix|electro house)(?![\p{L}\p{N}])/u;
const offbeat=/(?<![\p{L}\p{N}])(reggae|ska|reggaet[oó]n|afrobeats|funk|disco|salsa|merengue|bachata|cumbia)(?![\p{L}\p{N}])/u;
function style(text){
  if(metal.test(text))return {kind:'rave',accent:'metal',feel:'headbang'};
  if(triple.test(text))return {kind:'sway',accent:'conduct',feel:'waltz'};
  if(classical.test(text))return {kind:'sway',accent:'conduct',feel:'legato'};
  if(jazz.test(text))return {kind:'sway',accent:'jazz',feel:'swing'};
  if(rap.test(text))return {kind:'music',accent:'chain',feel:'backbeat'};
  if(bass.test(text))return {kind:'rave',accent:'bass',feel:'drop'};
  if(sad.test(text))return {kind:'sway',accent:'raincloud'};
  if(gentle.test(text))return {kind:'sway',feel:'legato'};
  if(fast.test(text))return {kind:'rave',feel:'drop'};
  if(offbeat.test(text))return {kind:'music',feel:'offbeat'};
}
function label(value){return String(value||'').slice(0,300).normalize('NFC').toLowerCase();}
// Use a single explicit tempo. A range or conflicting labels cannot supply one clock.
export function markedTempo(source){
  for(const raw of [source?.title,source?.album]){
    const text=label(raw);
    if(!text.includes('bpm'))continue;
    if(/(?:\d\s*(?:[-\u2013\u2014/]|to)\s*\d{2,3}\s*bpm|bpm[\s:=]+\d{2,3}\s*(?:[-\u2013\u2014/]|to)\s*\d)/.test(text))return;
    const marks=text.matchAll(/(?<![\p{L}\p{N}.,])(?:(\d{2,3}(?:[.,]\d{1,2})?)\s*bpm(?![\p{L}\p{N}])|bpm[\s:=]+(\d{2,3}(?:[.,]\d{1,2})?)(?![\p{L}\p{N}.,]))/gu);
    const tempos=new Set(Array.from(marks,m=>Number((m[1]||m[2]).replace(',','.'))));
    if(tempos.size>1)return;
    const [bpm]=tempos;
    if(bpm>=42&&bpm<=240)return bpm;
  }
}
// Broad catalog tags such as pop, country or soul use the default performance.
const club=/dance|electronic|house|garage|grunge|jungle/u,latin=/latin|brazil|caribbean|dancehall/u;
const quiet=/singer\/songwriter|new age|easy listening|folk|meditation|instrumental/u;
function catalogued(genre,title){
  const found=style(genre);
  if(found?.accent==='conduct'&&triple.test(title))return style(title);
  if(found)return found;
  if(/^trap/.test(genre))return style('rap');
  if(club.test(genre))return {kind:'rave',feel:'drop'};
  if(latin.test(genre))return {kind:'music',feel:'offbeat'};
  if(/blues/.test(genre))return {kind:'sway',feel:'swing'};
  if(quiet.test(genre))return {kind:'sway',feel:'legato'};
  return {kind:'music'};
}
export function musicStyle(source){
  if(source?.genre)return catalogued(label(source.genre),label(source.title));
  return style(label(source?.title))||style(label(source?.album))||{kind:'music'};
}

// Treat a music service, a music tag or an explicit musical label as evidence of music. A channel name alone
// is insufficient.
const listening=/(?:^|\.)(?:open\.spotify\.com|music\.youtube\.com|soundcloud\.com|bandcamp\.com|deezer\.com|tidal\.com|music\.apple\.com|music\.amazon\.[a-z.]{2,6}|pandora\.com|audiomack\.com|mixcloud\.com|music\.yandex\.[a-z]{2,3})$/;
const audioHosts=/(?:^|\.)(?:open\.spotify\.com|soundcloud\.com|bandcamp\.com|deezer\.com|tidal\.com|music\.apple\.com|music\.amazon\.[a-z.]{2,6}|pandora\.com|audiomack\.com|mixcloud\.com|music\.yandex\.[a-z]{2,3})$/;
const marked=/(?<![\p{L}\p{N}])(?:official (?:music )?(?:video|audio|lyrics?(?: video)?|visuali[sz]er)|music video|visuali[sz]er|remix(?:es)?|lyrics?|karaoke|live concert|songs?|album|playlist|acoustic|instrumental|soundtrack|ost|mixtape|full ep|dj (?:set|mix)|megamix|feat\.|ft\.|prod\. by|m\/v|música|canción|videoclip|audio oficial|video oficial|koncert|dalszöveg)(?![\p{L}\p{N}])|[([](?:audio|official|mv|cover|lyric video)[)\]]|песня|клип|текст песни/u;
const genreNoun=/(?<![\p{L}\p{N}])(?:music|mix|beats|radio|session|concert|live set|symphony|concerto|sonata|nocturne|philharmonic|orchestra|opera|waltz|walzer|bossa nova|bebop|smooth jazz|big band|hip[- ]?hop|boom bap|dubstep|drum (?:and|&|'n') bass|dnb|lo[- ]?fi|synthwave|techno|edm|trance|hardstyle|eurodance|reggaet[oó]n|afrobeats|(?:death|heavy|black|thrash|power|doom|symphonic) metal|metalcore|deathcore|djent|zene|música|musique|musik)(?![\p{L}\p{N}])|музык|симфон|оркестр/u;
const host=source=>String(source?.sourceHost||'').toLowerCase();
export function audioOnly(source){return audioHosts.test(host(source));}
// A strong music tag outranks a broad video category such as a lecture.
export function musicEvidence(source,strong=false){
  if(!source)return false;
  if(listening.test(host(source))||source.id==='app:player'&&source.film==='music')return true;
  const title=label(source.title);
  if(marked.test(title))return true;
  if(strong)return false;
  if(markedTempo(source))return true;
  if(source.id!=='app:player'&&label(source.album).trim())return true;
  return !!style(title)&&genreNoun.test(title)||/(?:\s-\stopic|vevo)$/.test(label(source.artist).trim());
}
export function musicalAccent(title){return style(title)?.accent||'';}

// Use offsets on the existing pulse, not a second clock, so seeks keep accents in phase.
export function groove(p,feel,beat,energy){
  const phase=beat*Math.PI*2,down=Math.max(0,Math.cos(phase))**3;
  const rise=Math.max(0,-Math.cos(phase))**2;
  const across=Math.sin(phase/2-.44);
  switch(feel){
    case 'waltz': {
      const bar=phase/3,travel=Math.sin(bar*.5-.55);
      const step=Math.max(0,Math.cos(bar))**2;
      p.squash+=.074*step*energy;
      p.lift+=104*(.5-.5*Math.cos(bar-.12))*energy;
      p.lean+=91*travel*energy;p.turn+=.21*travel*energy;
      p.roll+=.184*energy*Math.sin(.5*bar-.93);
      p.left+=energy*(.42+.32*travel);p.right+=energy*(.42-.32*travel);
      p.strokeR+=.45*energy*Math.sin(bar-1.03);p.strokeL+=.45*energy*Math.sin(bar-1.52);
      break;
    }
    case 'headbang':
      p.nod+=.127*energy*Math.sin(phase-.79);
      p.earL+=.181*energy*Math.sin(phase-1.67);
      p.earR+=.176*energy*Math.sin(phase-1.88);
      p.bow-=.143*energy*Math.sin(phase-2.05);break;
    case 'legato':
      p.roll+=.11*energy*Math.sin(phase/8);
      p.strokeL-=.31*energy*Math.cos(phase/4);
      p.strokeR+=.24*energy*Math.cos(phase/4-.45);break;
    case 'swing': {
      const skip=Math.sin(phase/2)+.41*Math.sin(phase*1.5-.32);
      p.lean+=42*energy*skip;p.roll+=.114*energy*skip;
      p.right+=.28*energy*rise;p.strokeR+=.32*energy*Math.sin(phase-.1);break;
    }
    case 'backbeat':
      p.turn+=.126*energy*across;
      p.nod+=.111*energy*(down-rise);p.left+=.34*energy*rise;break;
    case 'drop':
      p.squash+=.027*energy*down;p.lift+=35*energy*rise;
      p.strokeL+=.32*energy*Math.sin(phase-.35);p.strokeR+=.28*energy*Math.sin(phase-.64);break;
    case 'offbeat':
      p.lean+=58*energy*across;p.roll+=.13*energy*across;
      p.earL+=.215*energy*rise;p.lift+=41*energy*rise;p.nod-=.08*energy*rise;break;
  }
}
