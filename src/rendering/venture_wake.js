// One 2D flow field for the playfield. Vortex particles carry circulation
// with the current. Each hull feels local pressure on its own free surface.
const fluid=require('./venture_fluid.js');
const samples=32, stride=fluid.cells/samples;
const directions=Array.from({length:samples},(_,i)=>{
  const a=i*2*Math.PI/samples;
  return [Math.cos(a),Math.sin(a)];
});

function random(field) {
  field.seed=(Math.imul(field.seed,1664525)+1013904223)>>>0;
  return field.seed/4294967296;
}

function inflow(field,initial) {
  const radius=6+random(field)*17;
  const x=random(field)*(field.width+100)-50;
  const y=initial?random(field)*(field.height+120)-60:-60;
  // Circulation divided by 2π.
  const spin=(random(field)<0.5?-1:1)*radius*(50+random(field)*78);
  return {x,y,core:radius*radius,spin,ambient:true};
}

function create(width,height,seed) {
  const field={width,height,seed,particles:[],drift:18};
  const count=Math.min(80,Math.ceil((width+100)*(height+120)/8400));
  for(let i=0;i<count;i++)field.particles.push(inflow(field,true));
  return field;
}

// Regularised Biot-Savart velocity. The finite core keeps close passes
// smooth. Evaluate all velocities before moving any particle.
function advect(field,dt) {
  const {particles,width,height}=field;
  for(const p of particles) {
    let vx=0,vy=field.drift;
    for(const q of particles) {
      const x=p.x-q.x,y=p.y-q.y;
      const rate=q.spin/(x*x+y*y+q.core);
      vx-=rate*y;vy+=rate*x;
    }
    p.vx=vx;p.vy=vy;
  }
  let n=0;
  for(const p of particles) {
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.core+=4*4*dt; // viscous diffusion of a vortex core
    if(!p.ambient)p.spin*=Math.exp(-0.82*dt);
    const inside=p.x>=-80 && p.x<=width+80 && p.y>=-100 && p.y<=height+80;
    if(inside && Math.abs(p.spin)>35)particles[n++]=p;
    else if(p.ambient)particles[n++]=inflow(field,false);
  }
  particles.length=n;
}

// Sample the moving boundary in world space. Normal stagnation pressure
// pushes the leading edge in, fast tangential flow lowers local pressure.
// The inertial term moves metal forwards when a ship brakes.
function load(field,f,x,y,ax,ay,vy,dt,turbulent=false) {
  const pressure=f.load??=new Float32Array(fluid.cells);
  const accel=(vy-(f.vy??vy))/dt;
  f.vy=vy;
  // Eddies smaller than a vortex core contribute fluctuating pressure.
  // Use a separate stream so adding a hull cannot reseed the inflow.
  if(turbulent && !f.eddies)f.eddies={
    seed:field.seed^Math.imul(Math.round(x*13+y*31),0x9e3779b1),
    stress:new Float32Array(samples), load:new Float32Array(samples)
  };
  // Let eddy pressure build over 120 ms so fast changes in shear
  // do not rattle the rim. Contact impulses bypass this filter.
  const response=1-Math.exp(-dt/0.12);
  let meanX=0,meanY=0;
  for(let i=0;i<samples;i++) {
    const [c,s]=directions[i];
    const px=x+ax*c,py=y+ay*s;
    let u=0,v=field.drift-vy;
    for(const p of field.particles) {
      const dx=px-p.x,dy=py-p.y;
      const rate=p.spin/(dx*dx+dy*dy+p.core);
      u-=rate*dy;v+=rate*dx;
    }
    meanX+=u;meanY+=v;
    const len=Math.hypot(ay*c,ax*s);
    const nx=ay*c/len,ny=ax*s/len;
    const into=Math.min(0,u*nx+v*ny), along=v*nx-u*ny;
    // The incoming flow splits around a hull, increasing bow pressure.
    const dynamic=(turbulent?1.5:1)*into*into-0.48*along*along;
    pressure[i*stride]=23800*Math.tanh((dynamic*4.5+accel*ay*s)/23800);
    if(turbulent) {
      // Correlate pressure over ten pixels of relative travel. The
      // variance stays constant across speeds, but the applied load
      // vanishes at rest and saturates for very fast passes.
      const {stress}=f.eddies;
      const speed2=u*u+v*v, keep=Math.exp(-dt*Math.sqrt(speed2)/10);
      stress[i]=keep*stress[i]+Math.sqrt(3*(1-keep*keep))*(2*random(f.eddies)-1);
      // Stagnation at the bow leaves less energy for shear.
      const shear=speed2-0.65*into*into;
      const target=13200*shear/(speed2+169)*stress[i];
      f.eddies.load[i]+=response*(target-f.eddies.load[i]);
    }
  }
  if(turbulent) {
    // Each small eddy loads a patch, not a single point.
    const {load}=f.eddies;
    for(let i=0;i<samples;i++)
      pressure[i*stride]+=(load[(i+samples-1)%samples]+2*load[i]+load[(i+1)%samples])/4;
  }
  // Interpolate to the capillary grid without introducing corner creases.
  for(let i=0;i<fluid.cells;i+=stride) {
    const a=pressure[(i-stride+fluid.cells)%fluid.cells], b=pressure[i];
    const c=pressure[(i+stride)%fluid.cells], d=pressure[(i+2*stride)%fluid.cells];
    for(let j=1;j<stride;j++) {
      const t=j/stride;
      pressure[i+j]=b+0.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
    }
  }
  f.active=true;
  return [meanX/samples,meanY/samples];
}

// Shed a counter-rotating pair behind a moving hull. Accumulate circulation
// from the relative flow, so coasting with the fluid produces no wake.
function shed(field,f,x,y,rx,ry,u,v,dt) {
  const speed=Math.hypot(u,v);
  f.swept=(f.swept||0)+speed*dt;
  if(speed<5 || f.swept<ry*1.5 || field.particles.length>118)return;
  f.swept=0;
  const tx=u/speed,ty=v/speed;
  const span=0.8*Math.hypot(rx*ty,ry*tx);
  const back=Math.hypot(rx*tx,ry*ty);
  const spin=Math.min(1100,0.5*speed*span);
  for(const side of [-1,1]) {
    field.particles.push({x:x+back*tx-side*span*ty,y:y+back*ty+side*span*tx,
      core:144,spin:-side*spin});
  }
}

function advance(field,targets,lag,dt) {
  advect(field,dt);
  for(const h of targets) {
    const vy=h.dt?h.dy/h.dt:0, y=h.y-lag*vy;
    const f=h.metal.flow, rx=46*h.sx, ry=21*h.sy;
    const [u,v]=load(field,f,h.x,y,rx,ry,vy,dt,true);
    h.wakeU=u;h.wakeV=v;
  }
  // New vortices affect all neighbours on the next step regardless of order.
  for(const h of targets) {
    shed(field,h.metal.flow,h.x,h.y-lag*h.metal.flow.vy,46*h.sx,21*h.sy,h.wakeU,h.wakeV,dt);
  }
}

module.exports={create,advance,load};
