const {test}=require('node:test');
const assert=require('node:assert/strict');
const {surface,target,absorb,collector}=require('../../src/rendering/venture_fusion.js');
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
  assert.ok(pulse.sx>pulse.sy);
  assert.equal(settled.sx,settled.sy);
  assert.ok(settled.sx>1 && settled.sx<=1.115);
  assert.equal(hull(0,0).sx,1);
});
