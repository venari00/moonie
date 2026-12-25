import {hash} from './score.mjs';

// Use labels in the current title as hints. Do not inspect frames, URLs or history, store titles, or quote the
// triggering label.
const adult=/(?<![\p{L}\p{N}])(?:nsfw|not safe for work|adults? only|adult content|mature content|mature audiences only|age[- ]restricted|18\+ only|solo (?:para )?adultos|contenido (?:para )?adultos|csak felnőtteknek|felnőtt tartalom)(?![\p{L}\p{N}])|(?:^|[\s[(|])(?:18\+|\+18)(?=[\s\])|]|$)|\u{1F51E}|для взрослых|контент 18/u;
export function adultLabel(title) {
  return adult.test(String(title||'').slice(0,300).toLowerCase().normalize('NFC'));
}
export function cinema(title,source) {
  if(adultLabel(title))return 'avert';
  if(/\b(action movie|action film|car chase|fight scene|acción|akciófilm)\b|боевик/.test(title))return 'shades';
  if(/\b(anime|manga|anim[eé] opening|shonen|isekai)\b|аниме/.test(title))return 'band';
  if(/\b(tearjerker|sad (movie|film|scene)|emotional ending|película triste)\b|грустный фильм/.test(title))return 'tissue';
  if(/\b(live ?stream|live now|livestreaming|en directo|twitch)\b|прямой эфир/.test(title))return 'lightstick';
  if(/\b(movie|feature film|cinema|film trailer|trailer|película|mozi|s\d{1,2}e\d{1,3})\b|кино|фильм/.test(title) ||
    (source.id?.startsWith('app:')&&source.duration>3300))return 'popcorn';
  return '';
}
export {musicalAccent} from './genre.mjs';

export const lengths={
  hello:4.69, question:2.7, typing:4.1, copy:3.4, tabs:4.2, undo:2.85, code:4.6, parcel:4.7, delivered:3.4,
  charging:1.78, unplugged:3.95, rain:5.7, cold:5.7, heat:4.15, storm:3.6, festive:5.6, midnight:4.5, masked:4.8,
  popcorn:5.4, bite:2.8, tissue:4.8, heart:4.3, shades:3.86, band:4.2, lightstick:4.42, avert:3.7,
  offended:2.25, replay:2.7, applaud:3.71, metal:5.13, conduct:5.74, jazz:6.17, chain:4.98,
  raincloud:5.4, bass:4.46, encore:3.41, stunned:1.54,
  polish:3.41, moth:5.22, shadow:4.39, balance:4.58, scratch:3.1, sleepycap:5.8, roost:12.4, puppy:5.67,
  dizzy:2.94, pet:2.16, coffee:19.6, magus:7.35, meteor:6.6, catch:7.2
};

// Choose the gesture and caption separately so the same move can be silent. Only a genre's signature scene may
// repeat immediately.
export function variant(kind,sass,random,last,energetic) {
  const pick=(...options)=>{
    const fresh=options.filter(o=>o!==last||o===kind);
    const pool=fresh.length?fresh:options;
    return pool[Math.floor(random()*pool.length)];
  };
  switch(kind) {
    case 'hide':return pick('hide','hide','popcorn');
    case 'bashful':return pick('heart','bashful');
    case 'study':return pick('study','study','question');
    case 'calculator':return sass>.65?pick('calculator','calculator','skeptic'):'calculator';
    case 'avert':return sass<.19?pick('avert','hide'):pick('hide','bashful','avert','hide');
    case 'watch':return pick('stargaze','stargaze','popcorn','question');
    case 'popcorn':return pick('popcorn','popcorn','popcorn','bite','stunned');
    case 'shades':return pick('shades','shades','stunned');
    case 'band':return pick('band','band','lightstick');
    case 'metal':return pick('metal','metal','drop');
    case 'bass':return pick('bass','bass','drop');
    case 'chain':return pick('chain','chain','duet');
    case 'jazz':return pick('jazz','jazz','duet');
    case 'conduct':return pick('conduct','conduct','heart');
    case 'raincloud':return pick('raincloud','raincloud','tissue');
    case 'groove':return energetic?pick('lightstick','duet','heart','drop'):pick('lightstick','duet','heart');
    default:return kind;
  }
}
export function seasonal(date) {
  const month=date.getMonth()+1,day=date.getDate(),hour=date.getHours();
  if(month===1&&day===1&&hour===0&&date.getMinutes()<4)return 'midnight';
  if(month===12&&[24,25,26].includes(day))return 'festive';
  if(month===10&&day===31)return 'masked';
  return '';
}

// Draw rare events once per visit or eligible calendar day, not per frame or pointer movement.
export function rarity(date,uptime,random) {
  const hour=date.getHours();
  if(hour===3&&uptime>4*3600&&random()<.06)return 'coffee';
  const draw=random();
  if(draw<.00035)return 'magus';
  if(draw<.00126)return 'meteor';
  if(draw<.0029)return 'catch';
  if(draw<.0059)return 'photo';
  return '';
}

export function pointerGestures() {
  let angle,rotation=0,prev=0,lastX,stroke=0,strokes=0,petAt=-10,dizzyAt=-30;
  return (x,y,t)=>{
    const radius=Math.hypot(x,y);
    const a=Math.atan2(y,x);
    if(radius>=17&&radius<=78&&t-prev<.38&&angle!==undefined) {
      const delta=Math.atan2(Math.sin(a-angle),Math.cos(a-angle));
      if(Math.abs(delta)<1.42)rotation+=delta;else rotation=0;
      if(Math.abs(rotation)>Math.PI*3.52&&t-dizzyAt>21) {
        dizzyAt=t;rotation=0;angle=undefined;return 'dizzy';
      }
    }else rotation=0;
    angle=a;prev=t;
    if(y>=-31&&y<=3&&Math.abs(x)<29) {
      if(lastX===undefined||t-petAt>.43){lastX=x;strokes=0;stroke=0;}
      const delta=x-lastX;
      if(Math.abs(delta)>9&&Math.sign(delta)!==stroke){
        stroke=Math.sign(delta);strokes++;lastX=x;
      }else if(Math.sign(delta)===stroke)lastX=x;
      petAt=t;
      if(strokes>=3){strokes=0;return 'pet';}
    }else lastX=undefined;
    return '';
  };
}

// Track repeats for the current song only. A seek or source handoff is not a repeat.
export function trackCues() {
  let identity,plays=0,replays=0,lastJump=-100,lastExit=-100;
  return ({key,source,was,run,expected,position,music,now})=>{
    if(!key||identity!==hash(key)) {
      identity=hash(key);plays=replays=0;lastJump=lastExit=-100;return '';
    }
    if(!was||!run||!source)return '';
    const length=source.duration,delta=position-expected;
    if(music&&length>28&&position<4&&expected>length-4&&now-lastJump>12) {
      lastJump=now;plays++;return plays>1?'favourite':'encore';
    }
    if(music||!length||length<240)return '';
    if(length>1500&&position>=length-46&&position<length-7&&now-lastExit>90) {
      lastExit=now;return 'applaud';
    }
    if(delta>32&&delta<165&&expected<132&&now-lastJump>18){lastJump=now;return 'offended';}
    if(delta<-4&&delta>-95) {
      replays=now-lastJump<55?replays+1:1;lastJump=now;
      if(replays>=2){replays=0;return 'replay';}
    }
    return '';
  };
}
