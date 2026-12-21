const {test} = require('node:test');
const assert = require('node:assert/strict');
const {fracture, advance, field, spill, resize} = require('../../src/rendering/venture_fracture.js');

function hull() {
  const width=128, height=64, data=new Uint8ClampedArray(width*height*4);
  for (let i=0; i<width*height; i++) {
    const x=Math.abs(i%width-64), y=Math.abs(Math.floor(i/width)-32);
    if (x<42 && y<16) data[4*i+3]=255;
    else if (x<52 && y<8) data[4*i+3]=128;
  }
  return {width, height, data};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6, a+' != '+b);

test('fractures interlock with no missing or duplicated hull pixels', () => {
  const image=hull();
  const pieces=fracture(image,37,-2,-7,41,1).bodies;
  const indices=pieces.flatMap(p=>p.pixels).sort((a,b)=>a-b);
  const visible=Array.from({length:image.width*image.height},(_,i)=>i)
    .filter(i=>image.data[4*i+3]);
  assert.deepEqual(indices,visible);
  assert.ok(pieces.length>=23 && pieces.length<=26);
  assert.ok(pieces.every(p=>p.mass>0 && p.inertia>0 && p.edges.length>0));
});

test('fracture forces conserve total linear and angular momentum after the shot', () => {
  for (const [dx,dy] of [[3,-4],[-3,-4],[0,0]]) {
    const {bodies}=fracture(hull(),9,dx,dy,42,1.45);
    const vx=145*dx/5, vy=42+145*(dy ? dy/5 : -1);
    const sum=fn=>bodies.reduce((s,p)=>s+fn(p),0);
    close(sum(p=>p.mass*(p.vx-vx)),0);
    close(sum(p=>p.mass*(p.vy-vy)),0);
    close(sum(p=>p.inertia*p.spin+p.mass*(p.x*(p.vy-vy)-p.y*(p.vx-vx))),0);
    assert.ok(bodies.some(p=>Math.abs(p.spin)>1));
  }
});

test('the same game time produces identical debris at 30 and 120 fps', () => {
  function run(fps) {
    const wreck=fracture(hull(),3,0,-1,42,1);
    for (let i=1; i<=fps/2; i++) advance(wreck,i/fps,0,120,36);
    return wreck;
  }
  const wreck=run(30);
  assert.deepEqual(wreck,run(120));
  const before=structuredClone(wreck);
  advance(wreck,0.5,0,120,36);
  assert.deepEqual(wreck,before);
});

test('an oblique shield collision rebounds with energy loss and spin', () => {
  const p={x:0,y:-42,radius:6,drag:0.98,mass:40,inertia:720,vx:35,vy:100,angle:0,spin:0};
  const energy=()=>p.mass*(p.vx*p.vx+p.vy*p.vy)+p.inertia*p.spin*p.spin;
  const initial=energy();
  advance({tick:0,bodies:[p]},1/120,0,0,36);
  close(Math.hypot(p.x,p.y),42);
  assert.ok(p.vy<0 && p.spin!==0 && energy()<initial);
});

test('glancing debris contact exchanges momentum and spin without gaining energy', () => {
  const common={y:0, radius:5, drag:1, angle:0, spin:0};
  const a={...common, x:-3, mass:40, inertia:500, vx:70, vy:40};
  const b={...common, x:3, mass:80, inertia:1000, vx:-10, vy:-10};
  const bodies=[a,b];
  const energy=()=>bodies.reduce((sum,p)=>sum+p.mass*(p.vx*p.vx+p.vy*p.vy)+p.inertia*p.spin*p.spin,0);
  const initial=energy();
  advance({tick:0,bodies},1/120,0,300,36);
  close(a.mass*a.vx+b.mass*b.vx,2000);
  close(a.mass*a.vy+b.mass*b.vy,800);
  assert.ok(a.vx<b.vx && a.spin!==0 && b.spin!==0 && energy()<initial);
});

test('Nova produces more shards than a normal hit, with stable finite trajectories', () => {
  const image=hull();
  for (let seed=0; seed<12; seed++) {
    const normal=fracture(image,seed,1,-2,45,1);
    const nova=fracture(image,seed,1,-2,45,1.45);
    assert.ok(nova.bodies.length>normal.bodies.length && nova.bodies.length<=38);
    advance(nova,1.22,0,95,36);
    for (const p of nova.bodies) {
      assert.ok([p.x,p.y,p.angle,p.vx,p.vy,p.spin].every(Number.isFinite));
    }
  }
});

test('slow droplets coalesce, conserving mass, area and momentum before drag',()=>{
  const base={y:0,angle:0,spin:0,drag:1,vx:0,vy:0,inertia:80};
  const a={...base,x:-2,radius:3,mass:9,vx:16};
  const b={...base,x:2,radius:4,mass:16,vx:-9};
  advance({tick:12,bodies:[a,b]},13/120,0,200,36);
  assert.equal(a.removed,true);
  close(b.mass,25);close(b.radius,5);close(b.vx,0);
  close(b.x,14/25);
  assert.ok(b.strain>0);
});

test('a stretched bead overshoots, then rounds up under surface tension',()=>{
  const p={x:0,y:0,radius:5,angle:0,spin:0,drag:1,vx:0,vy:0,strain:0.8,rate:0};
  const wreck={tick:0,bodies:[p]};
  advance(wreck,0.075,0,200,36);
  assert.ok(p.strain<0);
  advance(wreck,0.75,0,200,36);
  assert.ok(Math.abs(p.strain)<0.01);
});

test('hull and fine spray stay in play across waves until entirely outside the viewport',()=>{
  const world=field();
  spill(world,fracture(hull(),3,0,-1,42,1),400,730,400,330,1,0,'#fff',0);
  const area=()=>world.bodies.reduce((s,p)=>s+p.radius**2,0);
  const original=area();
  advance(world,6,800,800,16,[],800,800);
  assert.ok(world.bodies.some(p=>p.jet));
  assert.ok(world.bodies.some(p=>!p.jet));
  close(area(),original);
  assert.equal(world.bridges.length,0);
  const before=structuredClone(world);
  advance(world,6,800,800,16,[],800,800);
  assert.deepEqual(world,before);
  resize(world,0.5,2);
  close(world.bodies[0].x,before.bodies[0].x/2);
  close(world.bodies[0].y,before.bodies[0].y*2);
  advance(world,80,800,800,16,[],400,1600);
  assert.equal(world.bodies.length,0);
});

test('partial edge crossings are retained and full exits release the bead',()=>{
  const world=field();
  const bead={x:101,y:50,vx:120,vy:0,radius:5,drag:1,angle:0,spin:0};
  world.bodies.push(bead);
  advance(world,1/120,0,0,16,[],100,100);
  assert.equal(world.bodies.length,1);
  advance(world,6/120,0,0,16,[],100,100);
  assert.equal(world.bodies.length,0);
});

test('mercury from different blasts can coalesce after the bridges have cleared',()=>{
  const world=field();
  const parcel={x:0,y:0,radius:3,mass:9,inertia:80,drag:1,angle:0,spin:0,vx:0,vy:0};
  world.bodies.push({...parcel,born:0},{...parcel,born:1.8,x:4});
  world.tick=240;
  advance(world,241/120,0,200,36);
  assert.equal(world.bodies.length,1);
  close(world.bodies[0].mass,18);
});

test('the shared current bends trajectories while carrying loose drops downstream',()=>{
  const world=field();
  const beads=[100,120,300].map(x=>({x,y:50,vx:0,vy:0,angle:0,spin:0,
    radius:3,mass:10,inertia:45,drag:0.98,born:0}));
  world.bodies.push(...beads);
  const turns=new Set();
  let separation=0;
  for(let frame=1;frame<=300;frame++) {
    advance(world,frame/60,700,700,36,[],800,800);
    if(frame>60) {
      turns.add(Math.sign(beads[0].vx));
      separation=Math.max(separation,Math.abs(beads[0].vx-beads[2].vx));
      assert.ok(beads.every(p=>p.vy>0));
    }
  }
  assert.equal(turns.size,2);
  assert.ok(beads.every(p=>p.y>145 && p.y<260));
  assert.ok(separation>8);
});
