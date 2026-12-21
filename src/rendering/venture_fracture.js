const {drop}=require('./venture_armour.js');
const {neck}=require('./venture_drops.js');

// Partition the struck silhouette into parcels of liquid. Coverage gives
// each parcel its mass and the shared edges distribute the incoming impulse.
function fracture({width, height, data}, seed, dx, dy, drift, power) {
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 0, uy = length ? dy / length : -1;
  // Place the first cells across the visible liquid, then smaller beads
  // along the path of the strike. Empty space around a wing gets no seeds.
  const solid=[];
  for (let i=0; i<width*height; i++) if (data[4*i+3]) solid.push(i);
  const pieces=[];
  const count=Math.min(solid.length,Math.round(26*power));
  for (let i=0; i<count; i++) {
    let sx=0, sy=0, best=-Infinity;
    for (let j=0; j<(i<count*0.5?10:3); j++) {
      const pixel=solid[Math.floor(random()*solid.length)];
      const x=pixel%width-width/2+0.5, y=Math.floor(pixel/width)-height/2+0.5;
      let gap=width*width+height*height;
      for (const p of pieces) gap=Math.min(gap,(p.sx-x)**2+(p.sy-y)**2);
      const bias=i<count*0.5 ? 0 : 1.1*(x*uy-y*ux)**2;
      const score=gap-bias;
      if (gap>5 && score>best) { sx=x; sy=y; best=score; }
    }
    if (best>-Infinity) pieces.push({
      sx,sy,pixels:[],edges:[],mass:0,x:0,y:0,inertia:0,angle:0,spin:0
    });
  }
  if (!pieces.length) return {bodies:[],tick:0};
  const phaseX=random()*6, phaseY=random()*6;
  const owner = new Int8Array(width * height).fill(-1);
  for (let i=0; i<owner.length; i++) {
    const m = data[i*4+3]/255;
    if (!m) continue;
    const col=i%width, row=Math.floor(i/width);
    const x=col-width/2+0.5, y=row-height/2+0.5;
    // Distort the Voronoi boundaries without removing or duplicating pixels.
    const px=x+1.1*Math.sin(y*0.75+phaseY)+0.45*Math.sin(y*1.6);
    const py=y+1.25*Math.sin(x*0.47+phaseX)+0.45*Math.sin(x*1.2);
    let nearest=Infinity;
    for (let j=0; j<pieces.length; j++) {
      const p=pieces[j];
      const d=(px-p.sx)**2+(py-p.sy)**2;
      if (d<nearest) { nearest=d; owner[i]=j; }
    }
    const p=pieces[owner[i]];
    p.pixels.push(i);
    p.mass+=m; p.x+=x*m; p.y+=y*m; p.inertia+=(x*x+y*y)*m;
  }

  const bodies=pieces.filter(p=>p.mass>0);
  for (const p of bodies) {
    p.x/=p.mass; p.y/=p.mass;
    p.inertia=Math.max(p.mass, p.inertia-p.mass*(p.x*p.x+p.y*p.y));
    p.radius=Math.sqrt(p.mass/Math.PI)*0.84;
    p.drag=drag(p.radius);
    p.strain=0;
    p.rate=0;
    p.life=0.67+random()*0.55;
    p.vx=ux*100*power; p.vy=drift+uy*100*power;
  }

  // Apply equal and opposite impulses across each fracture. The shared
  // contact point supplies torque about each fragment's own centre of mass.
  function impulse(p, x, y, jx, jy) {
    p.vx+=jx/p.mass; p.vy+=jy/p.mass;
    p.spin+=((x-p.x)*jy-(y-p.y)*jx)/p.inertia;
  }
  for (const a of bodies) {
    for (const i of a.pixels) {
      const col=i%width, row=Math.floor(i/width);
      for (const step of [1,width]) {
        if (step===1 && col===width-1) continue;
        const b=pieces[owner[i+step]];
        if (!b || b===a) continue;
        const x=col-width/2+(step===1 ? 1 : 0.5);
        const y=row-height/2+(step===1 ? 0.5 : 1);
        const nx=b.x-a.x, ny=b.y-a.y;
        const dist=Math.max(1, Math.hypot(nx,ny));
        // The near side takes the strongest shock. Limit tiny slivers.
        const pressure=power*760*Math.min(1,Math.min(a.mass,b.mass)/42)
          *Math.max(0.45,1-(x*ux+y*uy)/70);
        const jx=pressure*nx/dist, jy=pressure*ny/dist;
        impulse(a,x,y,-jx,-jy); impulse(b,x,y,jx,jy);
        a.edges.push(i); b.edges.push(i+step);
      }
    }
  }
  // Accelerate light chips away from the breach without adding net
  // momentum or torque. Each counter-impulse acts along the same line.
  const total=bodies.reduce((sum,p)=>sum+p.mass,0);
  for (let i=0; i<bodies.length; i++) {
    const a=bodies[i];
    for (let k=0; k<i; k++) {
      const b=bodies[k];
      const x=a.x-b.x, y=a.y-b.y;
      const speed=power*(96+random()*115)*Math.min(1,12/(a.radius+b.radius));
      const j=speed*a.mass*b.mass/(total*Math.max(1,Math.hypot(x,y)));
      impulse(a,a.x,a.y,x*j,y*j);
      impulse(b,b.x,b.y,-x*j,-y*j);
    }
  }
  for(const p of bodies) {
    p.angle=Math.atan2(p.vy-drift,p.vx);
    p.strain=Math.min(0.85,Math.hypot(p.vx,p.vy-drift)/400);
    p.rate=12*power;
  }
  return {bodies,tick:0};
}

function drag(radius) {
  return Math.exp(-(0.85+5/Math.max(1,radius))/hz);
}

function create(canvas,...args) {
  const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  const wreck=fracture(image,...args);
  // Keep just the physical state once the shared interface impulses are known.
  for(const p of wreck.bodies) {
    delete p.pixels;
    delete p.edges;
  }
  return wreck;
}

// Slow droplets adhere. Conserve mass, centre of mass, linear momentum,
// orbital and intrinsic angular momentum when they form a larger bead.
function merge(a,b) {
  const mass=a.mass+b.mass, ratio=b.mass/mass, reduced=a.mass*ratio;
  const dx=b.x-a.x, dy=b.y-a.y, vx=b.vx-a.vx, vy=b.vy-a.vy;
  const angular=a.inertia*a.spin+b.inertia*b.spin+reduced*(dx*vy-dy*vx);
  a.inertia+=b.inertia+reduced*(dx*dx+dy*dy);
  a.spin=angular/a.inertia;
  a.x+=ratio*dx; a.y+=ratio*dy;
  a.vx+=ratio*vx; a.vy+=ratio*vy;
  a.mass=mass;
  a.radius=Math.hypot(a.radius,b.radius);
  a.drag=drag(a.radius);
  a.angle=Math.atan2(dy,dx);
  a.strain=0.5; a.rate=-2;
  a.life=Math.max(a.life,b.life);
  b.life=0;
}

// Harder impacts rebound and excite a damped surface oscillation.
function collide(a,b,age) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const reach=a.radius+b.radius;
  const d2=dx*dx+dy*dy;
  if (d2>=reach*reach) return;
  if (age>0.09 && Math.hypot(b.vx-a.vx,b.vy-a.vy)<52) {
    merge(a,b);
    return;
  }
  if (d2<1e-8) return;
  const d=Math.sqrt(d2), nx=dx/d, ny=dy/d;
  const inv=1/a.mass+1/b.mass;
  const separation=(reach-d)/inv;
  a.x-=nx*separation/a.mass; a.y-=ny*separation/a.mass;
  b.x+=nx*separation/b.mass; b.y+=ny*separation/b.mass;
  const vx=b.vx-a.vx, vy=b.vy-a.vy;
  const closing=-(vx*nx+vy*ny);
  if (closing<=0) return;
  const ra=a.radius, rb=b.radius;
  for(const p of [a,b]) {
    p.angle=Math.atan2(ny,nx);
    p.rate=Math.max(-24,(p.rate||0)-closing*0.085);
  }
  const normal=1.38*closing/inv;
  const slip=vy*nx-vx*ny-a.spin*ra-b.spin*rb;
  const tangent=-slip/(inv+ra*ra/a.inertia+rb*rb/b.inertia);
  const friction=Math.max(-0.32*normal,Math.min(0.32*normal,tangent));
  const jx=nx*normal-ny*friction, jy=ny*normal+nx*friction;
  a.vx-=jx/a.mass; a.vy-=jy/a.mass; a.spin-=friction*ra/a.inertia;
  b.vx+=jx/b.mass; b.vy+=jy/b.mass; b.spin-=friction*rb/b.inertia;
}

// Advance to game time, preserving the unused fraction of a step. The
// player shield is a fixed circular collider and cannot take debris damage.
const hz=120, angularDamping=Math.exp(-0.85/hz);
function advance(wreck, age, shieldX, shieldY, shieldRadius, capture) {
  const target=Math.floor(age*hz);
  while (wreck.tick<target) {
    wreck.tick++;
    const bodies=wreck.bodies;
    for (let i=0; i<bodies.length; i++) {
      const p=bodies[i];
      if (wreck.tick>=p.life*hz) continue;
      for (let j=0; j<i; j++) {
        if (wreck.tick>=bodies[j].life*hz) continue;
        collide(p,bodies[j],wreck.tick/hz);
      }
    }
    for (const p of bodies) {
      if (wreck.tick>=p.life*hz) continue;
      // The dominant surface mode rings faster in smaller droplets.
      const frequency=Math.min(80,44*(5/p.radius)**1.5);
      p.rate=(p.rate||0)-(frequency**2*(p.strain||0)+15*(p.rate||0))/hz;
      p.strain=(p.strain||0)+p.rate/hz;
      const x=p.x, y=p.y;
      p.x+=p.vx/hz; p.y+=p.vy/hz; p.angle+=p.spin/hz;
      p.vx*=p.drag; p.vy*=p.drag; p.spin*=angularDamping;
      if(capture) {
        const t=wreck.tick/hz;
        const r=p.radius*Math.sqrt(Math.min(1,(p.life-t)/0.34));
        if(capture(x,y,p.x,p.y,r,age-t,1/hz)) {
          p.life=0;
          continue;
        }
      }
      const dx=p.x-shieldX, dy=p.y-shieldY, dist=Math.hypot(dx,dy);
      const overlap=shieldRadius+p.radius-dist;
      if (overlap<=0 || !dist) continue;
      const nx=dx/dist, ny=dy/dist, vn=p.vx*nx+p.vy*ny;
      p.x+=nx*overlap; p.y+=ny*overlap;
      if (vn>=0) continue;
      p.angle=Math.atan2(ny,nx); p.rate=Math.max(-30,vn*0.14);
      const bounce=-1.65*vn;
      const slip=-p.vx*ny+p.vy*nx-p.spin*p.radius;
      const friction=Math.min(0.25*bounce,Math.max(-0.25*bounce,
        -slip/(1+p.mass*p.radius*p.radius/p.inertia)));
      p.vx+=nx*bounce-ny*friction; p.vy+=ny*bounce+nx*friction;
      p.spin-=friction*p.mass*p.radius/p.inertia;
    }
  }
  return wreck;
}

// Brief bridges between neighbouring parcels stretch and pinch off.
// Reciprocal axis scaling keeps each oscillating drop's area constant.
function draw(ctx,renderer,wreck,x,y,age,colour) {
  ctx.save();
  ctx.translate(x,y);
  const bodies=wreck.bodies;
  if(age<0.19) {
    for(let i=0;i<bodies.length;i++) {
      const a=bodies[i];
      if(a.life<=age)continue;
      let nearest=null, gap=17;
      for(let j=0;j<i;j++) {
        const b=bodies[j];
        if(b.life<=age)continue;
        const d=Math.hypot(b.x-a.x,b.y-a.y)-a.radius-b.radius;
        if(d<gap) {nearest=b;gap=d;}
      }
      if(nearest)neck(ctx,a.x,a.y,nearest.x,nearest.y,
        1.22*Math.min(a.radius,nearest.radius)*(1-age/0.19)*(1-gap/17),colour);
    }
  }
  for(const p of bodies) {
    if(age>=p.life)continue;
    const fade=Math.min(1,(p.life-age)/0.34);
    ctx.globalAlpha=fade;
    drop(ctx,renderer,p.x,p.y,p.angle,p.radius*Math.sqrt(fade),
      Math.max(0.56,Math.min(2.4,1+p.strain)),colour);
  }
  ctx.restore();
}

module.exports={fracture,create,advance,draw};
