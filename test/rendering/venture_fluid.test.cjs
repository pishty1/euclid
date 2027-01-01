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

const wake=require('../../src/rendering/venture_wake.js');
const {surface,target}=require('../../src/rendering/venture_fusion.js');
const {advance:simulate,field}=require('../../src/rendering/venture_fracture.js');

function voyage({fps=60,seconds=6,vy=45,leader=false,still=false,seed=17}={}) {
  const world=field(seed), hull=surface(), other=surface();
  if(still)world.water={width:390,height:800,particles:[],drift:0};
  let moving=0;
  const route=(metal,t,y)=>target({},metal,2,82,1,195,y-vy/fps,y,t,1/fps);
  for(let i=1;i<=seconds*fps;i++) {
    const t=i/fps,y=90+t*vy,targets=[route(hull,t,y)];
    if(leader)targets.push(route(other,t,y+110));
    const before=hull.flow.height.slice();
    simulate(world,t,195,690,36,targets,390,800);
    if(hull.flow.height.some((v,j)=>Math.abs(v-before[j])>0.001))moving++;
    assert.ok(Math.abs(hull.flow.height.reduce((sum,h)=>sum+h,0))<0.001);
  }
  assert.equal(hull.area,0,'ambient flow adds no mercury');
  return {hull,world,moving};
}

test('no pressure or motion in a stationary bath until the hull moves',()=>{
  const quiet=voyage({still:true,vy:0});
  assert.equal(quiet.moving,0);
  assert.equal(quiet.world.water.particles.length,0);
  const moving=voyage({still:true});
  assert.ok(moving.hull.flow.height[cells/4]<0,'the leading edge compresses');
  assert.ok(moving.world.water.particles.length>=2);
  const pair=moving.world.water.particles.slice(-2);
  assert.equal(pair[0].spin,-pair[1].spin,'shed circulation balances');
});

test('a leading hull alters the following rim without touching it',()=>{
  const alone=voyage({still:true});
  const trailing=voyage({still:true,leader:true});
  assert.ok(trailing.hull.flow.height.some((v,i)=>Math.abs(v-alone.hull.flow.height[i])>0.05));
});

test('a ship coasting with the current is unloaded and braking reverses pressure',()=>{
  const water={particles:[],drift:45};
  const f=create(0);
  wake.load(water,f,0,0,46,21,45,1/60);
  assert.ok(f.load.every(v=>v===0));
  water.drift=0;
  wake.load(water,f,0,0,46,21,0,1/60);
  assert.ok(f.load[cells/4]<0 && f.load[cells*3/4]>0);
});

test('shared fluid moves quiet hulls independently of frame rate and pause',()=>{
  const a=voyage(),b=voyage({fps:30}),c=voyage({fps:120});
  assert.ok(a.moving>340);
  for(const other of [b,c]) {
    assert.ok(a.hull.flow.height.every((v,i)=>Math.abs(v-other.hull.flow.height[i])<0.0001));
  }
  const snapshot=structuredClone(a.world);
  simulate(a.world,6,195,690,36,[],390,800);
  assert.deepEqual(a.world,snapshot);
  assert.notDeepEqual(a.hull.flow.height,voyage({seed:47}).hull.flow.height);
});

// Compare the limited displacement used by both renderers in game pixels.
const offset=h=>5*Math.tanh(h/5);

test('unstruck borders travel visibly over a second without jumping each frame',()=>{
  for(const width of [390,1440]) {
    const world=field(3913), hull=surface(), dt=1/60;
    const low=new Float32Array(cells).fill(Infinity);
    const high=new Float32Array(cells).fill(-Infinity);
    let jump=0;
    for(let frame=1;frame<=120;frame++) {
      const t=frame*dt, y=90+t*48;
      const h=target({},hull,2,82,1,width/2,y-48*dt,y,t,dt);
      const before=hull.flow.height.slice();
      simulate(world,t,width/2,730,36,[h],width,844);
      if(frame<=60)continue;
      hull.flow.height.forEach((v,i)=>{
        const p=offset(v);
        low[i]=Math.min(low[i],p);
        high[i]=Math.max(high[i],p);
        jump=Math.max(jump,Math.abs(p-offset(before[i])));
      });
    }
    const spans=high.map((p,i)=>p-low[i]).sort();
    const median=spans[cells/2];
    assert.ok(median>1.2 && median<2.4,'idle travel stays visible and subtle');
    assert.ok(jump<0.5,'motion stays smooth at 60 Hz');
  }
});

test('a small merging drop dents the rim and sends a visible wave in both directions',()=>{
  const f=create(0), top=3*cells/4;
  strike(f,0,0,-20,3,180,0);
  advance(f,0.05);
  assert.ok(offset(f.height[top])<-3);
  advance(f,0.25);
  for(const direction of [-1,1]) {
    const crest=Array.from({length:16},(_,i)=>offset(f.height[top+direction*(8+i)]));
    assert.ok(Math.max(...crest)>1.4);
  }
  assert.ok(Math.abs(f.height.reduce((sum,h)=>sum+h,0))<0.001);
});
