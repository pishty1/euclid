const {test}=require('node:test');
const assert=require('node:assert/strict');
const {surface,volume,contraction,target,absorb,profile,followEdge}=require('../../src/rendering/venture_fusion.js');
const {advance,field,spill,fracture}=require('../../src/rendering/venture_fracture.js');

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
  const p={x:100,y:100,radius:3,vx:10,vy:900,angle:0,spin:0,drag:1};
  const wreck={tick:0,bodies:[p]};
  advance(wreck,1/60,0,400,36,[h]);
  assert.equal(wreck.bodies.length,0);
  const first={...p};
  for(const time of [1/60,0.5,0.75])advance(wreck,time,0,400,36,[h]);
  assert.deepEqual(p,first);
  assert.equal(h.metal.area,9*Math.PI);
});

test('a later enemy can absorb lingering shield spray after the original impact is gone',()=>{
  const world=field();
  spill(world,null,100,0,100,120,1,0,null,0);
  advance(world,4,500,500,16);
  const p=world.bodies[0];
  const h=hull(p.x,p.y);
  advance(world,4+1/60,500,500,16,[h]);
  assert.ok(h.metal.area>=Math.PI*p.radius**2);
  assert.ok(!world.bodies.includes(p));
});

test('the contact motion settles and growth is bounded and local to each hull',()=>{
  const h=hull(0,0);
  const at=t=>target({},h.metal,0,82,1,0,0,0,t,1/60);
  absorb([h],0,11,0,10,2,0,1/60);
  const pulse=at(1.05), settled=at(2);
  assert.ok(pulse.sx>1 && pulse.sx<settled.sx);
  assert.equal(pulse.sx,pulse.sy,'the distant edges do not squash');
  assert.equal(settled.sx,settled.sy);
  assert.ok(Math.abs(settled.sx**2-(1+4*Math.PI/(41*contraction**2)))<1e-8);
  const probe=t=>({...at(t),mask:h.mask});
  assert.ok(!absorb([hull(0,0)],13,0,12.8,0,1,0,1/60));
  assert.ok(absorb([probe(2)],13,0,12.8,0,1,0,1/60));
  assert.ok(at(3).sx>settled.sx);
  assert.equal(hull(0,0).sx,1);
});

// Flat lip with an upward normal and motion in the screen plane.
function impact(x0,y0,r,dt=1/60,h=hull(0,0)) {
  // Isolate the contact law on a stationary, perfectly flat lip.
  h.metal.flow=require('../../src/rendering/venture_fluid.js').create(0);
  h.mask=()=>({width:31,height:21,alpha:Uint8Array.from({length:31*21},(_,i)=>i>=31*10?255:0)});
  assert.ok(absorb([h],x0,y0,0,0,r,0,dt,'#4080ff'));
  return h.metal.joins[0];
}

test('contact time is substep accurate and local momentum drives the neck',()=>{
  const fast=hull(0,0), gentle=hull(0,0);
  const j=impact(0,-10,4,1/60,fast);
  assert.ok(Math.abs(j.time-(1-0.4/60))<1e-9);
  assert.equal(j.ny,-1);
  const hard=profile(j,j.time+j.duration/4);
  const soft=impact(0,-10,4,0.2,gentle);
  const slow=profile(soft,soft.time+soft.duration/4);
  assert.ok(hard.spread>slow.spread);
  assert.ok(hard.thickness<slow.thickness);
  assert.ok(Math.max(...fast.metal.flow.flux)>Math.max(...gentle.metal.flow.flux));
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
  for(const u of [0.01,0.3,0.6,0.95]) {
    const p=profile(j,j.time+j.duration*u);
    assert.ok(Math.abs(p.spread*p.thickness-j.radius**2*(1-u*u*(3-2*u)))<1e-6);
  }
  assert.equal(profile(j,j.time+j.duration+0.01),undefined);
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

test('swollen hulls keep surplus mass and break into drops of the right total volume',()=>{
  const h=hull(0,0);
  for(let i=0;i<5;i++)absorb([h],0,11,0,10,4,0,1/60);
  const grown=target({},h.metal,0,82,0,0,0,0,2,1/60);
  assert.equal(grown.sy,1.4);
  const total=41+5*16*Math.PI/contraction**2;
  assert.ok(Math.abs(volume(h.metal)-total)<1e-8);
  const image={width:20,height:20,data:new Uint8Array(1600).fill(255)};
  const pieces=fracture(image,14,0,-1,40,1,volume(h.metal)).bodies;
  const actual=pieces.reduce((sum,p)=>sum+Math.PI*(p.radius/contraction)**2,0);
  assert.ok(Math.abs(actual-total)<1e-8);
});

test('a following drop can hit exposed liquid above a solid hull',()=>{
  const h=hull(0,0);
  const width=145,height=73;
  const alpha=Uint8Array.from({length:width*height},(_,i)=>Math.floor(i/width)>=17?255:0);
  const before=alpha.slice();
  h.mask=()=>({width,height,alpha});
  assert.equal(absorb([h],0,-35,0,-29,2,0,1/120),false);
  assert.ok(absorb([h],0,-40,0,-23,7,0,1/120));
  h.time+=1/120;
  assert.ok(absorb([h],0,-35,0,-29,2,0,1/120));
  assert.equal(h.metal.joins.length,2);
  assert.equal(h.metal.area,Math.PI*49+Math.PI*4);
  assert.deepEqual(alpha,before,'other enemies can reuse the original mask');
});

test('a draining bead turns to follow the surface below it',()=>{
  const alpha=Uint8Array.from({length:41*31},(_,i)=>i>=41*15?255:0);
  const cap={x:0,y:0,nx:0.8,ny:-0.6,spread:6,thickness:3,tint:0.5};
  followEdge(cap,{width:41,height:31,alpha},1);
  assert.ok(Math.abs(cap.nx)<0.01 && cap.ny< -0.99);
});
