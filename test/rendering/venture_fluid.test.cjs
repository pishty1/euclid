const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cells,create,advance,strike}=require('../../src/rendering/venture_fluid.js');

function drop(tangent=0) {
  const f=create(0);
  strike(f,0,0,-20,6,240,tangent);
  return f;
}

test('surface tension sends crests both ways and settles without a mass change',()=>{
  const f=drop(), top=cells*3/4;
  advance(f,0.04);
  assert.ok(f.height[top]<-2);
  const peak=()=>f.height.indexOf(Math.max(...f.height));
  const near=Math.abs(peak()-top);
  assert.ok(near>0);
  advance(f,0.22);
  assert.ok(Math.abs(peak()-top)>near+4);
  for(let i=1;i<20;i++)assert.ok(Math.abs(f.height[top+i]-f.height[top-i])<1e-5);
  assert.ok(Math.abs(f.height.reduce((a,v)=>a+v,0))<1e-4);
  assert.ok(advance(f,0.65),'waves outlive the attached cap');
  assert.equal(advance(f,5),undefined);
  assert.ok(f.height.every(v=>v===0));
});

test('glancing momentum carries more metal downstream',()=>{
  const a=drop(350), b=drop(-350);
  advance(a,0.11);advance(b,0.11);
  const top=cells*3/4;
  const right=Math.max(...a.height.slice(top)),left=Math.max(...a.height.slice(0,top));
  assert.ok(right>left*1.5);
  for(let i=1;i<24;i++)assert.ok(Math.abs(a.height[top+i]-b.height[top-i])<1e-5);
});

test('a second wave combines with the first independently of frame rate or pause',()=>{
  const a=drop(), b=drop(), single=drop(), second=create(0);
  for(let i=0;i<=18;i++)advance(b,i/120);
  for(const f of [a,b,second])strike(f,0.15,17,-20,4,190,-45);
  const paused=b.height.slice();
  advance(b,0.15);
  assert.deepEqual(b.height,paused);
  for(let i=19;i<=36;i++)advance(b,i/120);
  for(const f of [a,single,second])advance(f,0.3);
  assert.deepEqual(a.height,b.height);
  assert.notDeepEqual(a.height,single.height);
  for(let i=0;i<cells;i++)assert.ok(Math.abs(a.height[i]-single.height[i]-second.height[i])<1e-4);
});

test('a burst of heavy drops remains finite across the rim seam',()=>{
  const f=create(0);
  for(let i=0;i<160;i++)strike(f,i/120,46,0,15,1400,(-1)**i*450);
  advance(f,1.4);
  assert.ok(f.height.every(Number.isFinite));
  assert.ok(f.height[1] && f.height[cells-1]);
  assert.ok(Math.abs(f.height.reduce((a,v)=>a+v,0))<0.001);
  assert.equal(advance(f,7),undefined);
});

test('ambient pressure continuously moves each rim without changing volume',()=>{
  const {current}=require('../../src/rendering/venture_fluid.js');
  const a=current(31,17), b=current(31,18);
  const initial=a.height.slice();
  let moving=0;
  for(let i=1;i<=600;i++) {
    const before=a.height.slice();
    advance(a,31+i/60);
    if(a.height.some((v,j)=>Math.abs(v-before[j])>0.01))moving++;
    assert.ok(a.height.every(v=>Math.abs(v)<5));
    assert.ok(Math.abs(a.height.reduce((sum,h)=>sum+h,0))<0.001);
  }
  assert.equal(moving,600);
  assert.notDeepEqual(a.height,initial);
  advance(b,41);
  assert.notDeepEqual(a.height,b.height);
  const paused=structuredClone(a);
  advance(a,41);
  assert.deepEqual(a,paused);
  const independent=current(31,17);
  advance(independent,41);
  assert.deepEqual(a,independent,'current depends on game time, not draw count');
});
