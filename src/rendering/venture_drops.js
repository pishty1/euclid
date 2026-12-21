// All positions are evaluated at game time. The head and its satellites
// follow the same curved path, closing up at the point of contact.
const {drop}=require('./venture_armour.js');
const palette=['#ffbb4c','#ff6e8d','#bd8cff','#55beff'];
function path(op,player,power,index,length,u) {
  const arc=Math.sin(Math.PI*u);
  let x=u*length, y=0;
  if (player) {
    if (power>1) y=arc*(power>1.2?38:14*Math.sin(2*Math.PI*u));
  } else if (op===0) x-=index*Math.min(21,length*0.12)*arc;
  else if (op===2) y=(index-1.5)*14*arc;
  else if (op===3) y=(2*index-1)*13*Math.sin(u*25)*arc;
  return {x,y};
}

// A liquid bridge narrows in the middle before surface tension breaks it.
function neck(ctx,x,y,tx,ty,r,colour) {
  const len=Math.hypot(tx-x,ty-y);
  if(len<1 || r<0.28)return;
  ctx.save();
  ctx.translate(x,y);ctx.rotate(Math.atan2(ty-y,tx-x));
  const g=ctx.createLinearGradient(0,-r,0,r);
  g.addColorStop(0,colour);g.addColorStop(0.38,'#f8ffff');
  g.addColorStop(0.59,'#436377');g.addColorStop(1,colour);
  ctx.fillStyle=g;
  ctx.beginPath();ctx.moveTo(0,-r);
  ctx.quadraticCurveTo(len*0.56,r*0.14,len,-r*0.55);
  ctx.lineTo(len,r*0.55);
  ctx.quadraticCurveTo(len*0.56,-r*0.14,0,r);
  ctx.fill();ctx.restore();
}

// Load is the collected area divided by pi. Round out a loaded shot
// and limit its visible radius to twice the original for legibility.
function size(power,load) {
  const base=8.1*power;
  return base*(1+load/(2*base*base+load));
}

function elongation(length,u) {
  return 0.79+Math.min(1,(1-u)*7)*(0.63+0.15*Math.sin(20*u)+Math.min(0.36,length/1400));
}

// Sweep the shot in its local frame, including the motion of loose beads.
// Subdivide curved paths so a slow frame can't cut across an Arc or Nova.
function collect(world,sx,sy,tx,ty,power,age,duration,dt,load,scale=1) {
  const dx=tx-sx, dy=ty-sy, heading=Math.atan2(dy,dx);
  const c=Math.cos(heading), s=Math.sin(heading), length=Math.hypot(dx,dy)-inset(dx,dy,scale);
  const end=Math.min(dt,duration-age);
  const at=t=>path(0,true,power,0,length,(age+t)/duration);
  let a=at(0);
  for(let t=0;t<end;) {
    const next=Math.min(end,t+1/120), b=at(next);
    const stretch=elongation(length,(age+(t+next)/2)/duration);
    const angle=Math.atan2(b.y-a.y,b.x-a.x), u=Math.cos(angle), v=Math.sin(angle);
    for(const p of world.bodies) {
      if(p.removed)continue;
      const x=p.x+p.vx*t-sx, y=p.y+p.vy*t-sy;
      const lx=c*x+s*y-a.x, ly=c*y-s*x-a.y;
      const vx=(p.vx*c+p.vy*s)*(next-t)-(b.x-a.x);
      const vy=(p.vy*c-p.vx*s)*(next-t)-(b.y-a.y);
      const r=size(power,load), along=r*stretch+p.radius, across=r/stretch+p.radius;
      const ax=(u*lx+v*ly)/along, ay=(u*ly-v*lx)/across;
      const bx=(u*vx+v*vy)/along, by=(u*vy-v*vx)/across;
      const closest=Math.min(1,Math.max(0,-(ax*bx+ay*by)/(bx*bx+by*by||1)));
      if((ax+closest*bx)**2+(ay+closest*by)**2>1)continue;
      p.removed=true;
      load+=p.radius*p.radius;
    }
    a=b;t=next;
  }
  return load;
}

function flight(ctx,renderer,heading,op,player,power,length,u,colour,load) {
  const count=player?1:[3,1,4,2][op];
  const radius=player?size(power,load):op===1?7.4:5.6;
  const pinch=Math.min(1,(1-u)*7);
  for(let i=0;i<count;i++) {
    const at=t=>path(op,player,power,i,length,t);
    const head=at(u), prev=at(u-0.002);
    const angle=Math.atan2(head.y-prev.y,head.x-prev.x);
    const stretch=elongation(length,u);
    const trail=player?6:3;
    for(let j=trail;j>0;j--) {
      const gap=radius*(1.2+j*0.95+0.065*j*j)*pinch;
      if(gap>=head.x) continue;
      const tail=at(u-gap/length);
      const r=radius*(0.47-0.35*j/trail);
      const sway=(j-1)*0.72*Math.sin(19*u+j*1.7+i)*pinch;
      if(j===1)neck(ctx,head.x,head.y,tail.x,tail.y,r*1.4,colour);
      drop(ctx,renderer,tail.x,tail.y+sway,angle,r,1.25,colour,heading);
    }
    drop(ctx,renderer,head.x,head.y,angle,radius,stretch,colour,heading);
  }
}

// Keep the impact sheet with the shot. The individual beads enter the
// same simulation as the broken hull, including spray reflected by the ship.
function spray(i,seed,power) {
  const a=Math.sin(i*2.39996+seed), b=Math.sin(i*5.47+seed);
  return {speed:(230+136*b)*power,angle:(i%2?1:-1)*(1.52+0.75*(1+a)),
          radius:2.2+1.12*Math.cos(i*4.19+seed)};
}

function inset(dx,dy,scale=1) {
  const distance=Math.hypot(dx,dy);
  return Math.min(distance*0.45,scale*distance/(Math.hypot(dx/42,dy/19)||1));
}

function tint(player,op,power) {
  return player?(power>1.2?'#e29fff':power>1?'#8bdaff':'#65ffdf'):palette[op];
}

function draw(ctx,renderer,sx,sy,tx,ty,age,duration,op,kind,power,load=0,scale=1) {
  const player=kind==='hit', shield=kind==='ship-hit';
  const dx=tx-sx, dy=ty-sy;
  const distance=Math.hypot(dx,dy);
  const colour=tint(player,op,power);
  // Keep the physics origin at the hull centre but land on its near face.
  const length=distance-(player?inset(dx,dy,scale):0);
  ctx.save();
  const heading=Math.atan2(dy,dx);
  ctx.translate(sx,sy);ctx.rotate(heading);
  if(!shield && age<duration)flight(ctx,renderer,heading,op,player,power,length,age/duration,colour,load);
  else {
    const elapsed=shield?age:age-duration;
    const sheet=1-elapsed/0.125;
    if(sheet>0)drop(ctx,renderer,length-elapsed*42,0,Math.PI/2,size(power,load)*sheet,2.1,colour,heading);
  }
  ctx.restore();
}
module.exports={path,collect,draw,neck,spray,inset,tint};
