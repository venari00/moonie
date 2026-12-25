import {audioOnly,filmReaction,musicEvidence,musicStyle} from './genre.mjs';
import {smooth} from './surface.mjs';
import {adultLabel, cinema, lengths} from './cues.mjs';
import {special} from './special.mjs';
import {breathOnGlass,mistLength,onGlass} from './doodles.mjs';
import {replies,replyPose} from './manners.mjs';
import {numbers,musicalPose} from './chorus.mjs';
import {curiosities,discover} from './discoveries.mjs';
import {nestTime,turnDown} from './nest.mjs';

// Choose a reaction from the selected session's metadata, not from screen contents.
export function reactionFor(source) {
  if (!source) return 'idle';
  const title = String(source.title || '').slice(0,300).toLowerCase().normalize('NFC');
  // A title marked for adults takes precedence for video. An audio-only service does not trigger a screen
  // reaction.
  if (!audioOnly(source) && adultLabel(title)) return 'avert';
  const film=filmReaction(source);
  if(film)return film;
  if (/\bmoonie\b/.test(title) && /\b(showcase|demo|tour|browser|desktop|walkthrough|novedades|bemutató)\b|обзор/.test(title)) return 'proud';
  if (/\b(podcasts?|interview|audiobook|audiolibro|hangoskönyv|entrevista)\b|подкаст|аудиокниг/.test(title)) return 'podcast';
  if (!musicEvidence(source,true)) {
    if (/\b(benchmark[s]?|leaderboard|evals?|evaluations?)\b/.test(title) &&
        /\b(ai|llms?|agi|gpt|gemini|claude|grok|models?)\b/.test(title)) return 'skeptic';
    if (/\b(gretl|macroeconomics|microeconomics|economics|economía|econometrics|supply and demand|közgazdaságtan|economía política)\b|экономик|эконометр/.test(title)) return 'calculator';
    if (/\b(recipes?|cook(?:ing|book)|how to (?:bake|cook)|baking|pastry chef|receta[s]?|cocina|recept|sütés)\b|рецепт|готовим/.test(title)) return 'chef';
    if (/\b(lecture[s]?|university|masterclass|tutorial|seminar|crash course|clase de|conferencia|előadás|egyetem)\b|лекци[яий]|семинар/.test(title)) return 'study';
    if (/\b(horror|jump ?scares?|scary|haunted|terror|película de miedo|rémfilm)\b|ужас[ыаов]|страшн/.test(title)) return 'hide';
    if (/\b(romantic|romance|romcom|rom-com|love scene|first kiss|boda|beso|romántica|romantikus|csók)\b|поцелу[йя]|романтич/.test(title)) return 'bashful';
    if (/\b(football|soccer|champions league|fifa|premier league|fútbol|futbol|labdarúgás|foci|uefa)\b|футбол/.test(title)) return 'fan';
    if (/\b(coding|programming|programación|programozás|debugging|refactor|typescript|javascript)\b|программирован/.test(title)) return 'study';
    if (/\b(wildlife|birdwatching|nature documentary|night sky|solar eclipse|astronomy|csillagászat)\b|астрономи/.test(title)) return 'stargaze';
    if (/\b(sleep|asmr|rain sounds|white noise|bedtime|lullaby|alvás)\b|колыбельн/.test(title)) return 'podcast';
    const movie=cinema(title,source);
    if(movie)return movie;
    if(!musicEvidence(source))return 'watch';
  }
  return musicStyle(source).kind;
}
export function musical(kind) { return kind==='music'||kind==='sway'||kind==='rave'; }

export const sceneDuration = {
  ...lengths,...mistLength,...replies,...curiosities,...numbers,nest:nestTime.end,
  study:6.1, calculator:5.1, skeptic:4.2, chef:5.4, hide:4.8, bashful:3.7,
  fan:5.2, proud:3.9, stargaze:4.5
};
const peak = (t, c, r) => smooth(r,0,Math.abs(t-c));
const span = (t,a,b,c,d) => smooth(a,b,t)*smooth(d,c,t);

// Use pose channels for accessories so dictation can interrupt a scene.
export function performScene(p, kind, t, side, context=kind, pulse) {
  if (t<0 || t>1) return;
  p.prop=kind;p.frame=t;p.side=side;
  if(Object.hasOwn(numbers,kind))return musicalPose(p,kind,t);
  if(Object.hasOwn(curiosities,kind))return discover(p,kind,t);
  if(Object.hasOwn(replies,kind))return replyPose(p,kind,t);
  if(kind==='nest')return turnDown(p,t,typeof context==='object'?context:undefined);
  if(onGlass(kind))return breathOnGlass(p,kind,t);
  if(lengths[kind])return special(p,kind,t,side,context,pulse);
  const show=span(t,0,.16,.78,1);
  const look=span(t,.12,.28,.7,.91);
  const start=peak(t,.092,.085),leave=peak(t,.873,.078);
  const blink=peak(t,.185,.043);
  p.squash+=.056*(start+leave);
  p.blink=Math.max(p.blink,blink);
  p.earL+=.2*start;p.earR+=.24*leave;
  p.roll+=.066*side*look;
  switch(kind) {
    case 'study': case 'calculator': case 'skeptic': {
      const skeptical=kind==='skeptic', calculator=kind==='calculator';
      const lift=peak(t,.145,.139)+peak(t,.84,.137);
      const tap=peak(t,.42,.095)+peak(t,.657,.094);
      const think=peak(t,.56,.145);
      p.glasses+=show;
      p.adjust+=lift+(skeptical?.88*tap:0);
      p.nod+=.18*look-.105*think;
      p.lookY+=.97*look-1.84*think;
      p.lookX+=look*(.71*Math.sin(35*t)-.5*side*think);
      p.coverR+=.73*lift;
      if(skeptical) {
        p.worry+=.75*look;p.wink+=.66*think;p.roll-=.24*look;
        p.earL+=.51*look;p.earR-=.15*look;
        p.coverR+=.8*tap;p.bow-=.091*tap;
        break;
      }
      p.coverL+=(calculator?.219:.295)*look;
      p.coverR+=calculator?.128*look+.118*tap:.349*look+.09*tap;
      p[calculator?'calculator':'notebook']+=span(t,.1,.23,.72,.88);
      p.write+=look*(calculator?tap:Math.sin(t*92));
      p.joy+=.5*leave; p.alert+=think*.73;
      break;
    }
    case 'chef':
      p.hat+=show;p.bow-=.069*look;
      p.joy+=.75*look;
      p.earL-=.12*show;p.earR-=.09*show;
      p.turn+=look*.18*Math.sin(t*14);
      p.coverL+=.47*peak(t,.43,.16);p.coverR+=.35*peak(t,.43,.16);
      p.mouth+=.34*peak(t,.45,.14);p.round+=look;
      p.blink+=span(t,.42,.49,.6,.68);
      p.left+=.65*peak(t,.73,.18); p.lift+=84*peak(t,.74,.138);
      p.glint=2*t-1;
      break;
    case 'hide': case 'bashful': {
      const shy=kind==='bashful', away=context==='avert';
      const peep=away?0:peak(t,.49,.145)+peak(t,.699,.098);
      const up=span(t,.07,.184,.78,.954);
      p.coverL+=up*(.99-(side<0?.55:.05)*peep);
      p.coverR+=up*(.97-(side>0?.55:.04)*peep);
      p.earL+=(shy?.52:.32)*up;p.earR+=.49*up;
      p.nod+=.12*up-.13*peep;p.squash+=.067*up;
      p.lookY-=peep*.78;p.lookX+=side*peep;
      p.worry+=shy?(away?.3*up:0):.6*up;p.joy+=shy&&!away?show:0;
      p.blink=up*(1-peep);
      p.alert+=shy?0:1.11*peep;
      p.roll+=side*(shy?.106:.08)*peep;
      p.lean+=16*look*Math.sin((shy?19:55)*t);
      break;
    }
    case 'fan':
      p.scarf+=show;p.wave+=look*Math.sin(t*31);
      p.earL+=.22*look*(1+Math.sin(t*31-.8));p.earR+=.24*look;
      p.joy+=show;p.mouth+=look*(.64+.31*Math.cos(31*t));
      p.left+=show*(.77+.13*Math.cos(31*t));p.right+=.48*look;
      p.strokeL+=.54*Math.sin(t*31)*look;
      p.blink+=span(t,.52,.57,.71,.76);
      p.lift+=79*look*(1+Math.cos(31*t));
      p.roll+=.157*look*Math.sin(t*15.5);
      break;
    case 'proud':
      p.coverL+=.45*look;p.coverR+=.45*look;
      p.breath+=.038*look;p.nod-=.18*look;p.joy+=look;
      p.lookY+=.94*look;
      p.blink+=span(t,.28,.33,.64,.73);
      p.lift+=69*look;p.glint=2*t-1;break;
    case 'stargaze':
      p.lookY-=look;p.lookX+=Math.sin(8*t)*look;
      p.turn+=.23*Math.sin(8*t-.4)*look;p.nod-=.2*look;
      p.alert+=look;p.left+=.45*look;
      p.mouth+=.23*look;p.round+=look;p.glint=2*t-1;
      break;
  }
}
