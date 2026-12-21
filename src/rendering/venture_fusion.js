// Each level of a formation owns its liquid. Joins use local coordinates
// so the captured bead stays attached as the recipient moves or resizes.
const armour=require('./venture_armour.js');
const {neck,spray,inset}=require('./venture_drops.js');
const settle=0.62;

function surface() {return {area:0,joins:[]};}

function shape(metal,time) {
  let pulse=0;
  for(const j of metal.joins) {
    const age=time-j.time;
    if(age<0 || age>=settle)continue;
    pulse+=j.r*0.018*Math.sin(age*29)*Math.exp(-age*6);
  }
  // Grow with the deposited area, while keeping stacked labels separated.
  const size=1+0.115*(1-Math.exp(-metal.area/490));
  const squash=Math.max(-0.09,Math.min(0.11,pulse));
  return {x:size*(1+squash),y:size/(1+squash)};
}

function target(renderer,metal,kind,width,id,x,oldY,y,time,dt) {
  const scale=shape(metal,time);
  return {metal,x,y,time,dt,dy:y-oldY,sx:scale.x*armour.scaleX(kind,width),sy:scale.y,
          mask:()=>armour.mask(renderer,kind,time,id)};
}

// Sweep against the moving silhouette, using radius in screen pixels.
// Only request the cached mask after the short segment reaches the hull.
function contact(h,x0,y0,x1,y1,r,lag,step) {
  const movement=h.dt?h.dy/h.dt:0;
  const localX=x0-h.x, localY=y0-h.y+movement*(lag+step);
  const dx=x1-x0, dy=y1-y0-movement*step;
  if(Math.abs(localX)>72*h.sx+r+Math.abs(dx) ||
     Math.abs(localY)>36*h.sy+r+Math.abs(dy))return;
  const {width,height,alpha}=h.mask();
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,r*0.7)));
  for(let i=0;i<=count;i++) {
    const u=i/count, x=localX+u*dx, y=localY+u*dy;
    const cx=x/h.sx+width/2-0.5, cy=y/h.sy+height/2-0.5;
    const left=Math.max(0,Math.ceil(cx-r/h.sx)), right=Math.min(width-1,cx+r/h.sx);
    const top=Math.max(0,Math.ceil(cy-r/h.sy)), bottom=Math.min(height-1,cy+r/h.sy);
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++) {
      if(alpha[row*width+col]<110)continue;
      if(((col-cx)*h.sx)**2+((row-cy)*h.sy)**2<=r*r)return {u,x,y};
    }
  }
}

// A fast drop can cross two stacked rims in one step. Only the first
// contact gets its mass, irrespective of the enemies' iteration order.
function absorb(targets,x0,y0,x1,y1,r,lag,step,colour) {
  if(r<0.6)return false;
  let recipient,first;
  for(const h of targets) {
    const hit=contact(h,x0,y0,x1,y1,r,lag,step);
    if(hit && (!first || hit.u<first.u)) {first=hit;recipient=h;}
  }
  if(!recipient)return false;
  const {metal,time}=recipient;
  metal.area+=Math.PI*r*r;
  metal.joins=metal.joins.filter(j=>time-j.time<settle);
  metal.joins.push({x:first.x,y:first.y,r,colour,time:time-lag-step*(1-first.u)});
  return true;
}

// The contact patch spreads along the tangent and fades as the bead
// flattens. Draw behind the readout and keep the glow off fracture masks.
function glint(ctx,j,age) {
  const u=age/0.48;
  ctx.save();
  ctx.translate(j.x,j.y);
  ctx.rotate(Math.atan2(j.y,j.x));
  ctx.translate(-j.r,0);
  ctx.scale(6+j.r,8+j.r+24*u);
  const shine=ctx.createRadialGradient(0,0,0,0,0,1);
  shine.addColorStop(0,'#d5ffff');
  shine.addColorStop(0.38,j.colour);
  shine.addColorStop(1,'rgba(30,170,200,0)');
  ctx.globalAlpha=0.72*(1-u)**2;
  ctx.globalCompositeOperation='lighter';
  ctx.fillStyle=shine;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

function draw(ctx,renderer,metal,kind,colour,width,time,id,wreck) {
  const scale=shape(metal,time);
  // Stretch a neck into the rim, flatten along it and draw the bead
  // underneath the hull as it is assimilated. Leave the text unscaled.
  for(const j of metal.joins) {
    const age=time-j.time;
    if(age<0 || age>0.38)continue;
    const u=age/0.38, inward=u*u*(3-2*u);
    const length=Math.max(1,Math.hypot(j.x,j.y));
    const nx=j.x/length, ny=j.y/length;
    const reach=Math.min(length,j.r*2+11);
    const x=j.x-nx*reach*inward, y=j.y-ny*reach*inward;
    const radius=j.r*(1-inward*0.85);
    neck(ctx,j.x-nx*reach,j.y-ny*reach,x,y,radius*1.2,colour);
    armour.drop(ctx,renderer,x,y,Math.atan2(ny,nx),radius,
                1-0.43*Math.sin(Math.PI*u),j.colour);
  }
  ctx.save();
  ctx.scale(scale.x,scale.y);
  armour.drawHull(ctx,renderer,kind,colour,width,time,id);
  ctx.restore();
  if(!wreck)for(const j of metal.joins) {
    const age=time-j.time;
    if(age>=0 && age<0.48)glint(ctx,j,age);
  }
}

// Hull parcels integrate in local coordinates at 120 Hz. The fine spray
// is analytic, so sweep each of those paths once per game update.
function collector(targets,wreck,sx,sy,tx,ty,power,age,dt,colour) {
  if(!targets?.length)return;
  if(age<0.55) {
    const angle=Math.atan2(ty-sy,tx-sx), c=Math.cos(angle), s=Math.sin(angle);
    const offset=inset(tx-sx,ty-sy);
    const step=Math.min(age,dt), seed=tx*0.3+ty;
    const x=p=>tx+c*(p.x-offset)-s*p.y;
    const y=p=>ty+s*(p.x-offset)+c*p.y;
    for(let i=0;i<20;i++) {
      if(wreck.absorbed & (1<<i))continue;
      const next=spray(i,seed,power,age);
      if(!next)continue;
      const old=spray(i,seed,power,age-step);
      if(absorb(targets,x(old),y(old),x(next),y(next),next.radius,0,step,colour))
        wreck.absorbed|=1<<i;
    }
  }
  return (x0,y0,x1,y1,r,lag,step)=>
    absorb(targets,x0+tx,y0+ty,x1+tx,y1+ty,r,lag,step,colour);
}

module.exports={surface,target,absorb,draw,collector};
