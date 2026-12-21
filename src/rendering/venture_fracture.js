// Cut the actual enemy sprite once at impact. Neighbouring pieces share
// the same broken edge, even through a thin wing or a hollow weapon mount.
function fracture({width, height, data}, seed, dx, dy, drift, power) {
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 0, uy = length ? dy / length : -1;
  // Place the first cells across the visible armour, then smaller chips
  // along the path of the strike. Empty space around a wing gets no seeds.
  const solid=[];
  for (let i=0; i<width*height; i++) if (data[4*i+3]) solid.push(i);
  const pieces=[];
  const count=Math.min(solid.length,Math.round(26*power));
  for (let i=0; i<count; i++) {
    let sx=0, sy=0, best=-Infinity;
    for (let j=0; j<10; j++) {
      const pixel=solid[Math.floor(random()*solid.length)];
      const x=pixel%width-width/2+0.5, y=Math.floor(pixel/width)-height/2+0.5;
      let gap=width*width+height*height;
      for (const p of pieces) gap=Math.min(gap,(p.sx-x)**2+(p.sy-y)**2);
      const bias=i<count*0.55 ? 0 : 0.5*(x*uy-y*ux)**2;
      const score=gap-bias;
      if (gap>5 && score>best) { sx=x; sy=y; best=score; }
    }
    if (best>-Infinity) pieces.push({
      sx,sy,pixels:[],edges:[],mass:0,x:0,y:0,inertia:0,angle:0,spin:0,
      left:width,right:0,top:height,bottom:0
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
    p.left=Math.min(p.left,col); p.right=Math.max(p.right,col);
    p.top=Math.min(p.top,row); p.bottom=Math.max(p.bottom,row);
  }

  const bodies=pieces.filter(p=>p.mass>0);
  for (const p of bodies) {
    p.x/=p.mass; p.y/=p.mass;
    p.inertia=Math.max(p.mass, p.inertia-p.mass*(p.x*p.x+p.y*p.y));
    p.radius=Math.max(1, Math.sqrt(2*p.inertia/p.mass));
    p.drag=Math.exp(-(0.85+5/p.radius)/hz);
    p.roll=(random()<0.5?-1:1)*(3+random()*11)*Math.min(1,7/p.radius);
    p.cool=0.08+random()*0.23;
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
  // Fuel vents from the opening seams in short staggered bursts.
  const gas=Array.from({length:Math.round(14*power)}, (_,i)=>{
    const p=bodies[Math.floor(random()*bodies.length)];
    const jet=power*(40+105*random());
    return {
      x:p.x*0.5, y:p.y*0.55, vx:p.vx*0.55+ux*jet, vy:p.vy*0.55+uy*jet,
      angle:random()*6.28, spin:(random()-0.5)*6, size:power*(13+random()*22),
      delay:i<5 ? 0 : random()*0.115, life:0.24+random()*0.31
    };
  });
  return {bodies,tick:0,gas};
}

// Pack both cooled metal and glowing seams into one surface per impact.
// Transparent gutters keep bilinear sampling from borrowing adjacent pixels.
function create(canvas, ...args) {
  const {width,height}=canvas;
  const image=canvas.getContext('2d').getImageData(0,0,width,height);
  const wreck=fracture(image,...args);
  const atlas=document.createElement('canvas');
  let cursor=0;
  for (const p of wreck.bodies) {
    p.w=p.right-p.left+1; p.h=p.bottom-p.top+1;
    p.u=cursor+1; cursor+=p.w+2;
    p.ox=p.left-width/2-p.x; p.oy=p.top-height/2-p.y;
  }
  if (!cursor) return wreck;
  atlas.width=cursor;
  const row=Math.max(...wreck.bodies.map(p=>p.h))+2;
  atlas.height=row*3;
  const ctx=atlas.getContext('2d');
  const pixels=ctx.createImageData(cursor,row*3);
  const source=new Uint32Array(image.data.buffer);
  const dest=new Uint32Array(pixels.data.buffer);
  for (const p of wreck.bodies) {
    const index=i=>(Math.floor(i/width)-p.top+1)*cursor+i%width-p.left+p.u;
    for (const i of p.pixels) {
      const k=index(i);
      dest[k]=source[i];
      // A separate coverage mask catches reflected light as a plate turns.
      const glint=(k+row*cursor*2)*4;
      pixels.data[glint]=186; pixels.data[glint+1]=220; pixels.data[glint+2]=255;
      pixels.data[glint+3]=pixels.data[4*k+3];
      if (pixels.data[4*k+3]>100 && pixels.data[4*k+1]<60) {
        pixels.data[4*k]+=24; pixels.data[4*k+1]+=30; pixels.data[4*k+2]+=38;
      }
    }
    for (const i of p.edges) {
      const k=index(i)*4;
      pixels.data[k]=90; pixels.data[k+1]=93; pixels.data[k+2]=96;
      const hot=k+row*cursor*4;
      pixels.data[hot]=255; pixels.data[hot+1]=137; pixels.data[hot+2]=48;
      pixels.data[hot+3]=pixels.data[k+3];
    }
    delete p.pixels; delete p.edges;
  }
  ctx.putImageData(pixels,0,0);
  wreck.atlas=atlas;
  return wreck;
}

// Use conservative contact discs inside the jagged pieces. Resolve the
// normal impulse and tangential slip at a common point, so a glancing
// collision transfers both momentum and spin.
function collide(a,b) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const reach=0.66*(a.radius+b.radius);
  const d2=dx*dx+dy*dy;
  if (d2>=reach*reach || d2<1e-8) return;
  const d=Math.sqrt(d2), nx=dx/d, ny=dy/d;
  const inv=1/a.mass+1/b.mass;
  const separation=(reach-d)/inv;
  a.x-=nx*separation/a.mass; a.y-=ny*separation/a.mass;
  b.x+=nx*separation/b.mass; b.y+=ny*separation/b.mass;
  const vx=b.vx-a.vx, vy=b.vy-a.vy;
  const closing=-(vx*nx+vy*ny);
  if (closing<=0) return;
  const ra=0.66*a.radius, rb=0.66*b.radius;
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
function advance(wreck, age, shieldX, shieldY, shieldRadius) {
  const target=Math.floor(age*hz);
  while (wreck.tick<target) {
    wreck.tick++;
    const bodies=wreck.bodies;
    for (let i=0; i<bodies.length; i++) {
      const p=bodies[i];
      if (wreck.tick>=p.life*hz) continue;
      for (let j=0; j<i; j++) {
        if (wreck.tick>=bodies[j].life*hz) continue;
        collide(p,bodies[j]);
      }
    }
    for (const p of bodies) {
      if (wreck.tick>=p.life*hz) continue;
      p.x+=p.vx/hz; p.y+=p.vy/hz; p.angle+=p.spin/hz;
      p.vx*=p.drag; p.vy*=p.drag; p.spin*=angularDamping;
      const dx=p.x-shieldX, dy=p.y-shieldY, dist=Math.hypot(dx,dy);
      const overlap=shieldRadius+p.radius-dist;
      if (overlap<=0 || !dist) continue;
      const nx=dx/dist, ny=dy/dist, vn=p.vx*nx+p.vy*ny;
      p.x+=nx*overlap; p.y+=ny*overlap;
      if (vn>=0) continue;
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

// Build a small, reusable sheet of turbulent gas. The same density field
// cools from incandescent fuel to soot, so the contours stay continuous.
let plume;
function plumeSheet() {
  const sheet=document.createElement('canvas');
  sheet.width=64*16; sheet.height=64;
  const ctx=sheet.getContext('2d');
  const pixels=ctx.createImageData(sheet.width,sheet.height);
  function hash(x,y) {
    const n=Math.sin(x*127.1+y*311.7)*43758.5453;
    return n-Math.floor(n);
  }
  function noise(x,y) {
    const i=Math.floor(x), j=Math.floor(y);
    const a=x-i, b=y-j;
    const u=a*a*(3-2*a), v=b*b*(3-2*b);
    return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)
          +(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;
  }
  for (let y=0; y<64; y++) for (let x=0; x<64; x++) {
    const cloud=0.5*noise(x/12,y/12)+0.28*noise(x/6,y/6)
      +0.15*noise(x/3,y/3)+0.07*noise(x,y);
    const r=Math.hypot(x-31.5,y-31.5)/32;
    const density=Math.max(0,Math.min(1,1.3*(1-r)+1.55*(cloud-0.57)))*(1-r**4);
    if (density<=0) continue;
    for (let t=0; t<16; t++) {
      const heat=Math.max(0,1-t/12);
      const energy=heat*(0.25+density);
      const k=4*(y*sheet.width+64*t+x);
      pixels.data[k]=66+410*energy;
      pixels.data[k+1]=66-45*heat+220*energy**2;
      pixels.data[k+2]=71-59*heat+150*energy**4;
      pixels.data[k+3]=255*density*(1-t/16);
    }
  }
  ctx.putImageData(pixels,0,0);
  return sheet;
}

function drawPlume(ctx,wreck,age) {
  if (age>0.68) return;
  plume ??= plumeSheet();
  ctx.save();
  for (const puff of wreck.gas) {
    const t=age-puff.delay;
    if (t<0 || t>=puff.life) continue;
    const progress=t/puff.life;
    const travel=(1-Math.exp(-5*t))/5;
    const radius=puff.size*(0.23+1.08*Math.sqrt(progress));
    ctx.save();
    ctx.translate(puff.x+puff.vx*travel,puff.y+puff.vy*travel);
    ctx.rotate(puff.angle+puff.spin*t);
    ctx.globalCompositeOperation=progress<0.45?'lighter':'source-over';
    ctx.globalAlpha=Math.min(1,(1-progress)*1.6)*0.87;
    ctx.drawImage(plume,64*Math.floor(progress*16),0,64,64,
      -radius,-radius*0.8,2*radius,1.6*radius);
    ctx.restore();
  }
  ctx.restore();
}

function draw(ctx, wreck, x, y, age) {
  ctx.save();
  ctx.translate(x,y);
  const row=wreck.atlas ? wreck.atlas.height/3 : 0;
  if (wreck.gas) drawPlume(ctx,wreck,age);
  for (const p of wreck.bodies) {
    if (age>=p.life) continue;
    const fade=Math.min(1,(p.life-age)/0.45);
    const heat=Math.exp(-age/p.cool);
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.rotate(p.angle);
    // Orthographic projection of a tumbling plate, retaining edge thickness.
    const tilt=p.roll*(1-Math.exp(-0.85*age))/0.85;
    const face=Math.cos(tilt);
    ctx.scale(1,Math.sign(face)*Math.max(0.12,Math.abs(face)));
    ctx.globalAlpha=fade;
    ctx.drawImage(wreck.atlas,p.u,1,p.w,p.h,p.ox,p.oy,p.w,p.h);
    const specular=Math.pow(Math.max(0,face*0.74+Math.cos(p.angle)*Math.sin(tilt)*0.67),22);
    ctx.globalCompositeOperation='lighter';
    if (heat>0.04) {
      ctx.globalAlpha=fade*heat;
      ctx.drawImage(wreck.atlas,p.u,1+row,p.w,p.h,p.ox,p.oy,p.w,p.h);
    }
    if (specular>0.05) {
      ctx.globalAlpha=fade*specular*0.54;
      ctx.drawImage(wreck.atlas,p.u,1+row*2,p.w,p.h,p.ox,p.oy,p.w,p.h);
    }
    ctx.restore();
  }
  ctx.restore();
}

module.exports={fracture,create,advance,draw};
