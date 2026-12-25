import {activeIndexAt} from '../../browser/fullscreen/lyrics/lyricsTimeline.mjs';
import {clamp, mix, smooth} from './surface.mjs';
import {danceFigure} from './choreography.mjs';
import {accents} from './chorus.mjs';
import {groove} from './genre.mjs';

const TAU = Math.PI*2;
export function hash(text) {
  let h = 2166136261;
  for (let i=0;i<text.length;++i) h=Math.imul(h^text.charCodeAt(i),16777619);
  return h>>>0;
}
function permutation(seed, n) {
  let x=Math.imul(seed^(n+1),0x21f0aaad);
  x=Math.imul(x^(x>>>15),0x735a2d97);
  return ((x^(x>>>15))>>>0)/4294967296;
}

// LRC marks line boundaries, not beats. Fit a pulse to regular phrase lengths, preferring four or eight beats
// when both fit. Bound the search independently of track length.
export function phrasing(lines, seed) {
  const fallback={beat:60/(92+seed%34), origin:0, fit:0};
  if (lines.length<4) return fallback;
  const starts=[];
  for(let i=0;i<lines.length && starts.length<64;i++) {
    if(!starts.length || lines[i].t-starts.at(-1)>.7) starts.push(lines[i].t);
  }
  if(starts.length<4)return fallback;
  let best=fallback;
  for (let ms=348;ms<=790;ms+=2) {
    const beat=ms/1000;
    let score=0, valid=0;
    for(let i=1;i<starts.length;++i) {
      const span=(starts[i]-starts[i-1])/beat;
      if(span>27 || span<1.65)continue;
      const count=Math.round(span), offset=span-count;
      const weight=count===8?1:count===4?.97:count%4===0?.92:count%2===0?.78:.55;
      score+=weight*Math.exp(-18*offset*offset);valid++;
    }
    const fit=valid<3?0:score/(starts.length-1);
    if(fit>best.fit)best={beat,origin:starts[0],fit};
  }
  if(best.fit<.38)return fallback;
  // Refine the period with the median of the inliers so a single break or irregular phrase does not shift
  // later downbeats.
  const matched=[];
  for(let i=1;i<starts.length;++i) {
    const span=starts[i]-starts[i-1],count=span/best.beat,n=Math.round(count);
    if(n>=2&&n<=27&&Math.abs(count-n)<.14)matched.push(span/n);
  }
  if(matched.length>=3) {
    matched.sort((a,b)=>a-b);
    best.beat=clamp((matched[matched.length>>1]+matched[(matched.length-1)>>1])/2,.348,.79);
  }
  return best;
}

function syllables(text) {
  const groups=text.toLowerCase().match(/[aeiouyáéíóúüöőűàâèêïouãõäåæøаеиоуыэюяё]+|[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]|[,.!?…]/gu);
  // For unfamiliar scripts, use a phrase envelope rather than estimating phonemes.
  const sounds=groups||Array.from(text.replace(/\s/gu,'')).filter(Boolean);
  return sounds.slice(0,36).map(group=>({
    round:/[ouüúóöőűоуёю]/u.test(group) ? 1 : .12,
    strength:/[,.!?…]/u.test(group)?0:/[aáàâаеэя]/u.test(group)?1:.7,
    weight:/[,.!?…]/u.test(group)?.66:group.length>1?1.32:/[ieиіе]/u.test(group)?.89:1
  }));
}
export function scoreTrack(identity, lines=[]) {
  const seed=hash(identity), pulse=phrasing(lines,seed);
  const phrases=lines.map((line,i)=>{
    const sounds=syllables(line.text);
    const end=Math.min(line.end??Infinity,lines[i+1]?.t??Infinity,
      line.t+clamp(sounds.length*.44+.4,1.6,6.8));
    const count=Math.min(sounds.length,Math.max(1,Math.floor((end-line.t)*5.25)));
    const pulses=[];
    let total=0;
    for(let j=0;j<count;++j){
      const vowel=sounds[Math.floor(j*sounds.length/count)];
      total+=vowel.weight;
      pulses.push({end:total,round:vowel.round,strength:vowel.strength});
    }
    for(const pulse of pulses)pulse.end/=total;
    return {pulses,end};
  });
  // Retain movement cues, not lyric text, after the card closes.
  return {seed,pulse,lines:lines.map(({t})=>({t})),phrases,cues:accents(lines,phrases)};
}
export function articulation(score, time) {
  const index=activeIndexAt(score.lines,time);
  if(index<0)return null;
  const phrase=score.phrases[index], start=score.lines[index].t;
  if(time>=phrase.end || !phrase.pulses.length) return null;
  const where=clamp((time-start)/(phrase.end-start));
  let at=0;
  while(at+1<phrase.pulses.length&&phrase.pulses[at].end<where)at++;
  const vowel=phrase.pulses[at],from=at?phrase.pulses[at-1].end:0;
  const amount=Math.sin(Math.PI*clamp((where-from)/(vowel.end-from)))**1.4;
  const envelope=smooth(0,.105,time-start)*smooth(0,.15,phrase.end-time);
  return {mouth:envelope*(.17+.76*amount)*vowel.strength,round:vowel.round, index};
}

// Follow playback position through seeks. Vary accents across repeated lines while keeping bar, phrase and
// section timing separate.
export function dance(p, score, time, intensity, feel, tempo) {
  const {seed, pulse:{beat,origin}}=score;
  // Keep lyric times in absolute seconds. An explicit BPM controls beat spacing; use half-time at high speeds.
  const period=tempo?(tempo>188?120:60)/tempo:beat;
  const pulse=(time-origin+.078)/period;
  const triple=feel==='waltz';
  const count=triple?pulse*4/3:pulse, phase=pulse*TAU, bar=Math.floor(count/4);
  const section=Math.floor(count/16), accent=permutation(seed,bar);
  const phrase=permutation(seed,section+900), step=permutation(seed,Math.floor(pulse)+490);
  const vocal=articulation(score,time+.033), bridge=!!score.lines.length&&!vocal;
  const beatLift=Math.cos(phase), weight=Math.max(0,beatLift)**3, sway=Math.sin(phase/4+.33);
  const slow=Math.sin(phase/8), sweep=Math.sin(phase/2-.62);
  const energy=intensity * (.65+phrase*.4) * (1-.33*smooth(.75,1,step));
  const drive=triple?energy*.36:energy;
  const across=smooth(0,.52,phrase), side=permutation(seed,bar+7)>.5?1:-1;
  const turn=across*sway+(1-across)*slow;
  p.roll+=drive*(.196*turn+.056*sweep);
  p.turn+=drive*(.19*slow+.048*sway);
  p.lean+=drive*(46*sway+26*sweep);
  p.shift+=drive*46*turn;
  p.nod+=drive*(.105*Math.cos(phase-.57)-.045);
  p.squash+=drive*(.084*weight-.027);
  p.lift+=drive*(51*(1-beatLift)+26*sweep);
  p.earL+=drive*(.19+.16*Math.sin(phase-1.21)+.115*sway);
  p.earR+=drive*(.15+.18*Math.sin(phase-1.49)-.092*sway);
  p.bow+=drive*.125*Math.cos(phase/2-1.6);
  p.joy+=intensity*(.69+.27*slow);
  const happy=accent>.62 || bridge;
  const lift=(.5-.5*Math.cos(phase/2));
  const fly=bridge&&accent>.45;
  const single=accent>.26&&accent<.61;
  const arms=fly ? .99+.12*Math.sin(phase*2-.48) : .11+.185*lift;
  p.left+=drive*(arms+(single&&side<0?.67*lift:0));
  p.right+=drive*(arms+(single&&side>0?.67*lift:0));
  if(fly) {
    p.lift+=drive*(165+30*Math.cos(phase*2));
    p.strokeL+=drive*.74*Math.sin(phase*1.25);
    p.strokeR+=drive*.74*Math.sin(phase*1.25-.21);
  }
  if (happy) {
    const eyes=clamp((Math.cos(phase/4-1.1)+.31)*2.4);
    p.blink=Math.max(p.blink,eyes*smooth(.43,.86,intensity));
  }
  p.lookX+=.54*turn*drive; p.lookY-=.38*lift*drive;
  if(vocal){
    p.mouth+=vocal.mouth*intensity;
    p.round=vocal.round;
  }
  const pair=Math.floor(count/8),block=Math.floor(pair/6);
  const order=permutation(seed,block+4821)>.5?1:5;
  const figure=(Math.floor(permutation(seed,block+1712)*6)+(pair-6*block)*order)%6;
  const lead=permutation(seed,pair+7531)<.5?-1:1;
  danceFigure(p,figure,lead,count-8*pair,Math.min(1.13,intensity)*(triple?.34:1)*(
    fly?.31:bridge?.92:.67+.28*permutation(seed,pair+219)
  ),bridge);
  if(feel)groove(p,feel,pulse,Math.min(1.08,energy)*(fly?.4:1));
  p.alert+=drive*(.25+.41*sway);
  p.glint=mix(-1,1,clamp(count-bar*4,0,1));
  return pulse;
}
