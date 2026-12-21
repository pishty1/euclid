const {test}=require('node:test');
const assert=require('node:assert/strict');
const {surface,target,absorb,collector,profile,followEdge}=require('../../src/rendering/venture_fusion.js');
const {advance}=require('../../src/rendering/venture_fracture.js');
const {spray}=require('../../src/rendering/venture_drops.js');

// A narrow cross leaves the corners transparent, like the moving hulls.
function hull(x,y,oldY=y) {
  const h=target({},surface(),0,82,0,x,oldY,y,1,1/60);
  const alpha=Uint8Array.from({length:21*21},(_,i)=>i%21===10||Math.floor(i/21)===10?255:0);
  h.mask=()=>({width:21,height:21,alpha});
  return h;
}

test('a grazing drop touches the actual metal and misses transparent corners',()=>{
  const h=hull(40,20);
  assert.equal(absorb([h],31,11,34,14,2,0,1/60),false);
  assert.equal(absorb([h],31,11,38,14,2,0,1/60),true);
  assert.equal(h.metal.area,4*Math.PI);
  assert.equal(h.metal.joins.length,1);
});

test('sweeping accounts for hull travel and chooses only the first level crossed',()=>{
  const a=hull(15,10), b=hull(15,64);
  assert.ok(absorb([a,b],15,100,15,-30,3,0,1/120));
  assert.equal(a.metal.area,0);
  assert.equal(b.metal.area,9*Math.PI);
  const moving=hull(0,30,-30);
  assert.ok(absorb([moving],0,0,0,0,1,0,1/60));
  assert.ok(moving.metal.joins[0].time<1);
});

test('absorbed hull parcels stop moving and transfer area once, even on replayed ticks',()=>{
  const h=hull(105,117);
  const p={x:0,y:0,radius:3,vx:10,vy:900,angle:0,spin:0,drag:1,life:1};
  const wreck={tick:0,bodies:[p]};
  const capture=collector([h],wreck,100,400,100,100,1,0.6,1/60,'#fff');
  advance(wreck,1/60,0,400,36,capture);
  assert.equal(p.life,0);
  const first={...p};
  for(const time of [1/60,0.5,0.75])advance(wreck,time,0,400,36,capture);
  assert.deepEqual(p,first);
  assert.equal(h.metal.area,9*Math.PI);
});

test('the analytic spray also sticks once and leaves unrelated beads in flight',()=>{
  const wreck={};
  const p=spray(0,0,1,0.12);
  const h=hull(p.x-42,p.y);
  collector([h],wreck,-200,0,0,0,1,0.12,1/60,'#fff');
  assert.equal(wreck.absorbed&1,1);
  assert.notEqual(wreck.absorbed,(1<<20)-1);
  const area=h.metal.area;
  collector([h],wreck,-200,0,0,0,1,0.12,1/60,'#fff');
  assert.equal(h.metal.area,area);
});

test('the contact motion settles and growth is bounded and local to each hull',()=>{
  const h=hull(0,0);
  const at=t=>target({},h.metal,0,82,1,0,0,0,t,1/60);
  for(let i=0;i<80;i++)absorb([h],0,11,0,10,6,0,1/60);
  const pulse=at(1.05), settled=at(2);
  assert.ok(pulse.sx>1 && pulse.sx<settled.sx);
  assert.equal(pulse.sx,pulse.sy,'the distant edges do not squash');
  assert.equal(settled.sx,settled.sy);
  assert.ok(settled.sx>1 && settled.sx<=1.115);
  assert.equal(hull(0,0).sx,1);
});

// Flat lip with an upward normal and motion in the screen plane.
function impact(x0,y0,r,dt=1/60) {
  const h=hull(0,0);
  h.mask=()=>({width:31,height:21,alpha:Uint8Array.from({length:31*21},(_,i)=>i>=31*10?255:0)});
  assert.ok(absorb([h],x0,y0,0,0,r,0,dt,'#4080ff'));
  return h.metal.joins[0];
}

test('contact time is substep accurate and local momentum drives the neck',()=>{
  const j=impact(0,-10,4);
  assert.ok(Math.abs(j.time-(1-0.4/60))<1e-9);
  assert.equal(j.ny,-1);
  const hard=profile(j,j.time+j.duration/4);
  const soft=impact(0,-10,4,0.2);
  const slow=profile(soft,soft.time+soft.duration/4);
  assert.ok(hard.spread>slow.spread);
  assert.ok(hard.thickness<slow.thickness);
  assert.ok(hard.strength>slow.strength);
  assert.equal(hard.x,0);
});

test('opposite glancing contacts slide in opposite directions along the surface',()=>{
  const left=impact(8,-10,4),right=impact(-8,-10,4);
  const a=profile(left,left.time+0.065);
  const b=profile(right,right.time+0.065);
  assert.ok(a.x<left.x && b.x>right.x);
  assert.ok(Math.abs(a.x+b.x)<1e-6);
  assert.equal(a.y,b.y);
});

test('the wet patch broadens, drains and settles on the game clock',()=>{
  const j=impact(0,-14,7);
  assert.ok(j.duration>impact(0,-14,2).duration);
  const start=profile(j,j.time), mid=profile(j,j.time+j.duration/3);
  assert.ok(mid.bridge>start.bridge && mid.lift<start.lift);
  assert.ok(mid.spread>start.spread && mid.thickness<start.thickness);
  assert.deepEqual(profile(j,j.time+j.duration/3),mid);
  const end=profile(j,j.time+j.duration+0.01);
  assert.equal(end.thickness,0);
  assert.equal(end.tint,0);
  assert.ok(end.travel>mid.travel && end.strength<mid.strength);
  assert.equal(profile(j,j.time+j.duration+0.25),undefined);
});

test('a sliding contact stays rooted to the nearest moving edge',()=>{
  const j=impact(0,-10,4);
  const lobe=profile(j,j.time+j.duration*0.5);
  const mask={width:21,height:21,alpha:Uint8Array.from({length:441},(_,i)=>i<=21*13+20?255:0)};
  followEdge(lobe,mask,1);
  assert.ok(Math.abs(lobe.y-3)<0.08);
  assert.ok(Math.abs(lobe.x)<0.08);
});

test('the neck returns to the connected lip after catching a satellite',()=>{
  const width=41, height=31;
  const alpha=Uint8Array.from({length:width*height},(_,i)=>Math.floor(i/width)<=18?255:0);
  alpha[width*25+20]=255;
  const j={x:0,y:10,nx:0,ny:1,thickness:1,tint:0.1};
  followEdge(j,{width,height,alpha},1);
  assert.ok(Math.abs(j.y-3)<0.25);
});
