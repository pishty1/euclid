// Cut the actual enemy sprite once at impact. Neighbouring pieces share
// the same broken edge, even through a thin wing or a hollow weapon mount.
function fracture({width, height, data}, seed, dx, dy, drift, power) {
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 0, uy = length ? dy / length : -1;
  // Surround a cracked core with irregular outer plates. Bias the
  // central break towards the incoming round, and vary the outer cuts.
  const phase = random()*2*Math.PI + Math.atan2(uy,ux);
  const pieces = Array.from({length:8}, (_, i) => {
    const a=phase+(i+random()*0.58)*2*Math.PI/7;
    return {
      sx:i ? Math.cos(a)*(29+random()*18) : -ux*10,
      sy:i ? Math.sin(a)*(14+random()*11) : -uy*6,
      pixels:[], edges:[], mass:0, x:0, y:0, inertia:0, angle:0, spin:0,
      left:width, right:0, top:height, bottom:0
    };
  });
  const phaseX=random()*6, phaseY=random()*6;
  const owner = new Int8Array(width * height).fill(-1);
  for (let i=0; i<owner.length; i++) {
    const m = data[i*4+3]/255;
    if (!m) continue;
    const col=i%width, row=Math.floor(i/width);
    const x=col-width/2+0.5, y=row-height/2+0.5;
    // Distort the Voronoi boundaries without removing or duplicating pixels.
    const px=x+1.65*Math.sin(y*0.75+phaseY)+0.8*Math.sin(y*1.6);
    const py=y+1.8*Math.sin(x*0.47+phaseX)+0.8*Math.sin(x*1.2);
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
        const pressure=power*1220*Math.min(1,Math.min(a.mass,b.mass)/200)
          *Math.max(0.45,1-(x*ux+y*uy)/70);
        const jx=pressure*nx/dist, jy=pressure*ny/dist;
        impulse(a,x,y,-jx,-jy); impulse(b,x,y,jx,jy);
        a.edges.push(i); b.edges.push(i+step);
      }
    }
  }
  return {bodies,tick:0};
}

function create(canvas, ...args) {
  const {width,height}=canvas;
  const image=canvas.getContext('2d').getImageData(0,0,width,height);
  const wreck=fracture(image,...args);
  const source=new Uint32Array(image.data.buffer);
  for (const p of wreck.bodies) {
    const sprite=document.createElement('canvas');
    sprite.width=p.right-p.left+1; sprite.height=p.bottom-p.top+1;
    const ctx=sprite.getContext('2d');
    const pixels=ctx.createImageData(sprite.width,sprite.height);
    const dest=new Uint32Array(pixels.data.buffer);
    const index=i=>(Math.floor(i/width)-p.top)*sprite.width+i%width-p.left;
    for (const i of p.pixels) dest[index(i)]=source[i];
    // Light the exposed faces, leaving the original coloured trim intact.
    for (let i=0; i<pixels.data.length; i+=4) {
      if (pixels.data[i+3]>100 && pixels.data[i+1]<60) {
        pixels.data[i]+=26; pixels.data[i+1]+=32; pixels.data[i+2]+=40;
      }
    }
    for (const i of p.edges) {
      const offset=4*index(i);
      pixels.data[offset]=255; pixels.data[offset+1]=185; pixels.data[offset+2]=104;
    }
    ctx.putImageData(pixels,0,0);
    p.sprite=sprite;
    p.ox=p.left-width/2-p.x; p.oy=p.top-height/2-p.y;
    delete p.pixels; delete p.edges;
  }
  return wreck;
}

// Advance to game time, preserving the unused fraction of a step. The
// player shield is a fixed circular collider and cannot take debris damage.
const hz=120, damping=Math.exp(-1.45/hz), angularDamping=Math.exp(-0.85/hz);
function advance(wreck, age, shieldX, shieldY, shieldRadius) {
  const target=Math.floor(age*hz);
  while (wreck.tick<target) {
    wreck.tick++;
    for (const p of wreck.bodies) {
      p.x+=p.vx/hz; p.y+=p.vy/hz; p.angle+=p.spin/hz;
      p.vx*=damping; p.vy*=damping; p.spin*=angularDamping;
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

function draw(ctx, wreck, x, y, age) {
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha=Math.min(1,Math.max(0,(0.92-age)/0.62));
  for (const p of wreck.bodies) {
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.rotate(p.angle);
    ctx.drawImage(p.sprite,p.ox,p.oy);
    ctx.restore();
  }
  ctx.restore();
}

module.exports={fracture,create,advance,draw};
