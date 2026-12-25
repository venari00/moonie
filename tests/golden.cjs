// Run node tests/golden.cjs to regenerate the seeded fixtures for the Rust geometry tests.
const fs=require('fs'),path=require('path');
const companion=path.resolve(__dirname,'../ui/companion');
const {placement}=require(path.join(companion,'src/main/desktopDock/placement.js'));
const {resolvePlacement}=require(path.join(companion,'src/main/desktopDock/placementStore.js'));
const {dockBounds}=require(path.join(companion,'src/main/desktopDockLayout.js'));
let seed=20261225;
const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const int=(a,b)=>a+Math.floor(random()*(b-a+1)),yes=p=>random()<(p??.5);
const area=()=>({x:yes()?0:int(-3000,3000),y:yes()?0:int(-900,900),width:yes(.15)?int(300,700):int(900,3900),height:yes(.15)?int(180,560):int(600,2100)});
const cases=[];
for(let i=0;i<1500;i++){
  const a=area(),media=yes(.8),lyrics=yes(.7),comments=yes(),carry=yes(.3);
  const anchor=yes(.1)?null:{x:a.x+int(-200,a.width+200),y:a.y+int(-200,a.height+200)};
  const prior={side:yes()?'right':'left',drop:yes(.3)};
  const seam=yes(.3)?{left:yes()?dockBounds(area()).width:0,right:yes()}:null;
  const out=placement(a,{companion:true,lyrics,widget:false,asides:comments,sassiness:55},media,false,carry,false,anchor,prior,seam||undefined);
  cases.push({area:a,media,lyrics,comments,carry,anchor,prior,seam,out});
}
fs.writeFileSync(path.join(__dirname,'placement.json'),JSON.stringify(cases));
const moves=[];
for(let i=0;i<400;i++){
  const from=area(),to=yes(.3)?{...from,x:int(-500,500)}:area(),side=yes()?'right':'left';
  const spot={x:from.x+int(0,from.width),y:from.y+int(0,from.height)};
  const display=workArea=>({id:1,label:'',bounds:workArea,workArea});
  const out=resolvePlacement({display:{id:1,bounds:from},area:from,...spot,...(side==='right'?{side}:{})},[display(to)]).anchor;
  moves.push({from,to,side,spot,out});
}
fs.writeFileSync(path.join(__dirname,'remap.json'),JSON.stringify(moves));
