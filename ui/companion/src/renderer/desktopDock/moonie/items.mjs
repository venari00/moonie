import {stationery} from './stationery.mjs';
import {showtime,snack} from './showtime.mjs';

import {seasons,lightning} from './seasons.mjs';
import {night,sparkle} from './night.mjs';
import {belongings} from './belongings.mjs';
import {stageProps} from './chorus.mjs';
import {treasures,knock} from './treasures.mjs';
import {windows} from './nest.mjs';

const cast={...stageProps,...treasures,...belongings,...stationery,...showtime,...seasons,...night,nest:windows};
export function items(c,project,p,image) {
  cast[p.prop]?.(c,project,p,image);
}
export function foreground(c,project,p) {
  if(p.prop==='knock')knock(c,project,p);
  if(p.prop==='storm'||p.prop==='charging')lightning(c,project,p);
  if(p.prop==='polish')sparkle(c,project,p);
  if(p.prop==='popcorn'||p.prop==='bite')snack(c,project,p);
}
