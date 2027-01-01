// A thin band of liquid surrounding the equation. Staggered shallow-water
// grid: elevation at cell centres, volume flux across the next face.
// One circuit of the reference hull is about 240 game pixels.
const cells=128, wrap=cells-1, dx=240/cells, hz=240;
const speed=81, tension=112, viscosity=16, drag=4.1;
const aspect=2.2;
const position=(x,y,ratio=aspect)=>Math.atan2(y*ratio,x)*(cells/(2*Math.PI))+cells;

function create(time) {
  return {height:new Float32Array(cells), flux:new Float32Array(cells),
    pressure:new Float32Array(cells), tick:Math.floor(time*hz), active:false};
}

// A weak circulating pressure gradient keeps an unstruck surface alive.
// Randomise only the slowly changing load on the liquid. Height and flow
// are integrated by the same solver that receives incoming droplets.
function random(w) {
  w.state=(Math.imul(w.state,1664525)+1013904223)>>>0;
  return w.state/4294967296;
}

function current(time,seed) {
  const f=create(time);
  const wind={state:(Math.imul(seed+1,0x9e3779b1)^0xb5297a4d)>>>0,
    from:new Float32Array(cells),to:new Float32Array(cells),age:0,duration:0};
  wind.at=random(wind)*cells;
  wind.speed=(random(wind)<0.5?-1:1)*(9+9*random(wind));
  f.wind=wind;
  f.active=true;
  // Start with liquid in motion, even when the hull enters late in a game.
  for(let i=0;i<hz/2;i++)step(f);
  return f;
}

function drive(w,p) {
  if(w.age>=w.duration) {
    const next=w.from;
    w.from=w.to;w.to=next;
    w.duration=Math.round(hz*(0.47+random(w)*0.49));
    w.age=0;
    // Blend broad eddies and shorter perturbations around the closed rim.
    next.fill(0);
    for(const n of [2,3,4,6,9,13]) {
      const phase=random(w)*2*Math.PI;
      const strength=(0.48+0.92*random(w))*speed*speed/Math.sqrt(n);
      for(let i=0;i<cells;i++)next[i]+=strength*Math.sin(phase+2*Math.PI*n*i/cells);
    }
  }
  const t=w.age++/w.duration, blend=t*t*(3-2*t);
  w.at=(w.at+w.speed/hz+cells)%cells;
  const offset=Math.floor(w.at), u=w.at-offset;
  for(let i=0;i<cells;i++) {
    const a=(i+offset)&wrap, b=(a+1)&wrap;
    const from=w.from[a]+u*(w.from[b]-w.from[a]);
    const to=w.to[a]+u*(w.to[b]-w.to[a]);
    p[i]+=from+blend*(to-from);
  }
}

function step(f) {
  const {height:h,flux:q,pressure:p}=f;
  // Curvature raises pressure under a crest. Viscosity preferentially
  // damps short waves. No source term here: growth is handled by shape().
  for(let i=0;i<cells;i++) {
    const curvature=(h[(i-1)&wrap]-2*h[i]+h[(i+1)&wrap])/(dx*dx);
    p[i]=speed*speed*h[i]-tension*tension*curvature;
  }
  if(f.wind)drive(f.wind,p);
  let prev=q[wrap], first=q[0];
  for(let i=0;i<cells;i++) {
    const next=i===wrap?first:q[i+1];
    const viscous=viscosity*(prev-2*q[i]+next)/(dx*dx);
    prev=q[i];
    q[i]+=((p[i]-p[(i+1)&wrap])/dx+viscous-drag*q[i])/hz;
  }
  let peak=0;
  for(let i=0;i<cells;i++) {
    h[i]+=(q[(i-1)&wrap]-q[i])/(hz*dx);
    peak=Math.max(peak,Math.abs(h[i]),Math.abs(q[i])/speed);
  }
  if(!f.wind && peak<0.014) {
    f.active=false;
    h.fill(0);q.fill(0);
  }
}

function advance(f,time) {
  if(!f)return;
  const tick=Math.floor(time*hz+1e-8);
  while(f.active && f.tick<tick) {
    step(f);
    f.tick++;
  }
  f.tick=Math.max(f.tick,tick);
  return f.active?f:undefined;
}

// An impact pushes liquid out either side of the contact. A glancing
// strike carries extra flow in the direction of the incident tangent.
// The associated change in height is the divergence of this flux, so
// waves redistribute the existing metal without creating extra volume.
function strike(f,time,x,y,radius,normal,tangent,ratio=aspect) {
  advance(f,time);
  const centre=position(x,y,ratio);
  const width=Math.min(7,1.35+radius*0.48)/dx;
  const load=radius*radius/(radius+2.8);
  const push=load*(36+196*normal/(normal+155));
  const slide=load*130*tangent/(150+Math.abs(tangent));
  for(let i=Math.floor(centre-4*width);i<=centre+4*width;i++) {
    const z=(i+0.5-centre)/width;
    const impulse=(push*z+slide)*Math.exp(-0.5*z*z);
    const k=i&wrap;
    f.flux[k]=Math.max(-950,Math.min(950,f.flux[k]+impulse));
  }
  f.active=true;
}

// Map the same elliptical surface coordinate to pixels for the collision
// mask and Canvas fallback. WebGPU uses the equivalent map in coalesce.
let lookup;
function mapping(width,height) {
  if(lookup && lookup.width===width && lookup.height===height)return lookup;
  const map=new Float32Array(width*height*3);
  for(let i=0;i<width*height;i++) {
    const x=i%width-(width-1)/2,y=Math.floor(i/width)-(height-1)/2;
    const ny=y*aspect*aspect;
    const len=Math.max(1,Math.hypot(x,ny));
    map[3*i]=position(x,y);
    map[3*i+1]=x/len;map[3*i+2]=ny/len;
  }
  return lookup={width,height,map};
}

// Limit the excursions of a very crowded rim to preserve the glass.
// Interpolate both the field and the source to avoid pixel-sized jumps.
function warp(f,width,height,source,out,channels) {
  const {map}=mapping(width,height), h=f.height;
  for(let i=0;i<width*height;i++) {
    const a=map[3*i], k=Math.floor(a);
    const v=h[k&wrap]+(h[(k+1)&wrap]-h[k&wrap])*(a-k);
    const d=5*Math.tanh(v/5);
    const x=Math.max(0,Math.min(width-1.001,i%width-d*map[3*i+1]));
    const y=Math.max(0,Math.min(height-1.001,Math.floor(i/width)-d*map[3*i+2]));
    const l=Math.floor(x), t=Math.floor(y), u=x-l, w=y-t;
    for(let c=0;c<channels;c++) {
      const j=(t*width+l)*channels+c, b=j+width*channels;
      out[i*channels+c]=(1-w)*((1-u)*source[j]+u*source[j+channels])
                           +w*((1-u)*source[b]+u*source[b+channels]);
    }
  }
}

module.exports={cells,aspect,create,current,advance,strike,warp};
