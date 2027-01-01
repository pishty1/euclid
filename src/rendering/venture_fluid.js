// A thin band of liquid surrounding the equation. Staggered shallow-water
// grid: elevation at cell centres, volume flux across the next face.
// One circuit of the reference hull is about 240 game pixels.
const cells=128, wrap=cells-1, dx=240/cells, hz=240;
const speed=81, tension=112, viscosity=16, drag=4.1;
const aspect=2.2;
const position=(x,y,ratio=aspect)=>Math.atan2(y*ratio,x)*(cells/(2*Math.PI))+cells;

function create(time) {
  return {height:new Float32Array(cells), flux:new Float32Array(cells),
    pressure:new Float32Array(cells), tick:Math.floor(time*hz+1e-8), active:false};
}

function step(f) {
  const {height:h,flux:q,pressure:p}=f;
  // Curvature raises pressure under a crest. Viscosity preferentially
  // damps short waves. No source term here: growth is handled by shape().
  for(let i=0;i<cells;i++) {
    const curvature=(h[(i-1)&wrap]-2*h[i]+h[(i+1)&wrap])/(dx*dx);
    p[i]=speed*speed*h[i]-tension*tension*curvature+(f.load?.[i]??0);
  }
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
  if(!f.load && peak<0.014) {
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
function strike(f,time,x,y,radius,normal,tangent,{ratio=aspect,merge=true}={}) {
  advance(f,time);
  const centre=position(x,y,ratio);
  // A merging drop opens a neck. Surface tension pulls the patch
  // outwards as it drains, even on a slow approach. A rebound only
  // transfers the incident momentum.
  const neck=merge?radius/(radius+2):0;
  const width=Math.min(merge?9:7,1.35+radius*0.48+5*neck)/dx;
  const load=radius*radius/(radius+2.8);
  const impact=normal/(normal+155);
  const push=load*(36+196*impact)+neck*(530+950*impact);
  const slide=(load*130+neck*1100)*tangent/(150+Math.abs(tangent));
  const limit=merge?1850:950;
  for(let i=Math.floor(centre-4*width);i<=centre+4*width;i++) {
    const z=(i+0.5-centre)/width;
    const impulse=(push*z+slide)*Math.exp(-0.5*z*z);
    const k=i&wrap;
    f.flux[k]=Math.max(-limit,Math.min(limit,f.flux[k]+impulse));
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

module.exports={cells,aspect,create,advance,strike,warp};
