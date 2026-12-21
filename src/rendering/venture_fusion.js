// Each level of a formation owns its liquid. Joins use local coordinates
// so the captured bead stays attached as the recipient moves or resizes.
const armour=require('./venture_armour.js');
const {spray,inset}=require('./venture_drops.js');
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const smooth=t=>t*t*(3-2*t);
function rgb(colour) {
  if(!colour)return [1,1,1];
  if(colour.startsWith('#')) {
    const hex=colour.length===4?colour.slice(1).replace(/./g,'$&$&'):colour.slice(1);
    return hex.match(/../g).map(v=>parseInt(v,16)/255);
  }
  return colour.match(/[0-9]+/g).map(v=>Number(v)/255);
}
function surface() {return {area:0,joins:[]};}

// Reserve the area once on contact. Transfer it gradually as the exposed
// lobe drains into the rim. No whole-ship oscillation or sudden size jump.
function shape(metal,time) {
  let area=metal.area;
  for(const j of metal.joins) {
    const progress=clamp((time-j.time)/j.duration,0,1);
    area-=Math.PI*j.r*j.r*(1-smooth(progress));
  }
  return 1+0.115*(1-Math.exp(-Math.max(0,area)/490));
}

function target(renderer,metal,kind,width,id,x,oldY,y,time,dt) {
  const scale=shape(metal,time);
  return {metal,x,y,time,dt,dy:y-oldY,sx:scale*armour.scaleX(kind,width),sy:scale,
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
  // Find the earliest crossing of a covered pixel, avoiding both tunnelling
  // and the row-order bias of using the first overlapping pixel as a normal.
  const xScale=h.sx, yScale=h.sy, cx=width/2-0.5, cy=height/2-0.5;
  const left=Math.max(0,Math.ceil(cx+(localX+Math.min(0,dx)-r)/xScale));
  const right=Math.min(width-1,cx+(localX+Math.max(0,dx)+r)/xScale);
  const top=Math.max(0,Math.ceil(cy+(localY+Math.min(0,dy)-r)/yScale));
  const bottom=Math.min(height-1,cy+(localY+Math.max(0,dy)+r)/yScale);
  const speed2=dx*dx+dy*dy;
  let u=Infinity, px,py;
  for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++) {
    if(alpha[row*width+col]<110)continue;
    const x=localX-(col-cx)*xScale, y=localY-(row-cy)*yScale;
    const c=x*x+y*y-r*r, dot=x*dx+y*dy;
    const disc=dot*dot-speed2*c;
    if(c>0 && (dot>=0 || disc<0))continue;
    const t=c<=0?0:c/(Math.sqrt(disc)-dot);
    if(t<=1 && t<u){u=t;px=col;py=row;}
  }
  if(u>1)return;
  // Average the local coverage gradient over a few pixels so curved lips
  // and angled wings guide the liquid instead of individual pixel stairs.
  let nx=0, ny=0;
  for(let row=Math.max(0,py-3);row<=Math.min(height-1,py+3);row++) {
    for(let col=Math.max(0,px-3);col<=Math.min(width-1,px+3);col++) {
      const a=alpha[row*width+col]/255;
      nx+=a*(px-col)/xScale;
      ny+=a*(py-row)/yScale;
    }
  }
  const x=localX+u*dx, y=localY+u*dy;
  if(Math.hypot(nx,ny)<1 || nx*dx+ny*dy>0) {
    nx=x-(px-cx)*xScale;ny=y-(py-cy)*yScale;
  }
  if(Math.hypot(nx,ny)<0.01){nx=-dx;ny=-dy;}
  const len=Math.hypot(nx,ny);
  if(len>0){nx/=len;ny/=len;}else ny=1;
  const inv=step>0?1/step:0;
  return {u,x,y,nx,ny,normal:Math.max(0,-(dx*nx+dy*ny)*inv),tangent:(dy*nx-dx*ny)*inv};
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
  const {nx,ny,normal,tangent}=first;
  const radius=r/recipient.sy;
  // A larger bead has a longer capillary time. Bound the range to keep
  // small spray visible and to handle simultaneous special attacks.
  const duration=clamp(0.13+0.012*radius**1.5,0.15,0.49);
  const pressure=normal/(normal+170);
  const slip=clamp(tangent*0.062,-radius*1.4,radius*1.4);
  metal.joins=metal.joins.filter(j=>time-j.time<j.duration+0.24);
  metal.joins.push({x:first.x/recipient.sy-radius*nx,y:first.y/recipient.sy-radius*ny,
    nx,ny,r,radius,duration,pressure,slip,colour:rgb(colour),time:time-lag-step*(1-first.u)});
  return true;
}

// Model the neck, rim displacement and split capillary crest in the
// contact frame. Both renderers use these parameters on the game clock.
function profile(j,time) {
  const age=time-j.time;
  if(age<0 || age>=j.duration+0.24)return;
  const u=clamp(age/j.duration,0,1), drain=smooth(u);
  const r=j.radius;
  const compression=(0.32+0.47*j.pressure)*Math.sin(Math.PI*u)*Math.exp(-1.8*u);
  const slip=j.slip*(1-Math.exp(-age*19));
  const spread=r*(1+compression+0.65*drain);
  const thickness=r*(1-drain)**0.55/(1+compression);
  const lift=r*(1-1.42*drain-0.93*compression);
  const bridge=r*(0.12+0.88*Math.sqrt(Math.min(1,u*4)))*(1-drain);
  const travel=age*(96+48*j.pressure);
  const strength=r*(0.44+0.47*j.pressure)*(1-Math.exp(-age*48))*Math.exp(-age*6)
    *clamp((j.duration+0.24-age)/0.16,0,1);
  return {x:j.x-j.ny*slip,y:j.y+j.nx*slip,nx:j.nx,ny:j.ny,
    lift,spread,thickness,bridge,travel,strength,colour:j.colour,tint:1-drain};
}

// Only the component containing the readout can drain an incoming bead.
// A small satellite can catch the bead, but must not strand it outside
// the hull. Cache the connected rim alongside each animation mask.
function connectedRim(mask) {
  if(mask.rim)return mask.rim;
  const {width,height,alpha}=mask;
  const queue=new Uint16Array(alpha.length);
  const seen=new Uint8Array(alpha.length);
  const centre=Math.floor(height/2)*width+Math.floor(width/2);
  // The readout covers the centre on all six hulls.
  queue[0]=centre;seen[centre]=1;
  let end=1;
  const rim=[];
  const offsets=[-width,-1,1,width];
  for(let i=0;i<end;i++) {
    const pixel=queue[i];
    let boundary=false;
    for(const offset of offsets) {
      const k=pixel+offset;
      if(k<0 || k>=alpha.length || alpha[k]<110){boundary=true;continue;}
      if(!seen[k]){seen[k]=1;queue[end++]=k;}
    }
    if(boundary && alpha[pixel]>=110)rim.push(pixel);
  }
  mask.rim=rim;
  return rim;
}

// Reproject the neck onto the moving lip, blending nearby edge samples
// so a sliding contact can move by fractions of a pixel.
function followEdge(j,mask,scale) {
  if(j.thickness<=0.08)return;
  const {width,height}=mask;
  const cx=width/2-0.5, cy=height/2-0.5;
  let sum=0, ax=0, ay=0;
  for(const i of connectedRim(mask)) {
    const x=(i%width-cx)*scale, y=Math.floor(i/width)-cy;
    const dx=x-j.x, dy=y-j.y;
    const d=dx*dx+dy*dy+1.5*(dx*j.ny-dy*j.nx)**2;
    const w=1/(3+d)**3;
    sum+=w;ax+=w*x;ay+=w*y;
  }
  if(!sum)return;
  const dx=ax/sum-j.x, dy=ay/sum-j.y;
  const speed=1.65+2.35*clamp(2-Math.hypot(dx,dy)/3,0,1);
  const weight=smooth(clamp((1-j.tint)*speed,0,1));
  j.x+=dx*weight;
  j.y+=dy*weight;
}

function draw(ctx,renderer,metal,kind,colour,width,time,id) {
  const scale=shape(metal,time);
  const joins=[];
  let mask;
  for(const j of metal.joins) {
    const active=profile(j,time);
    if(!active)continue;
    if(active.thickness>0.08) {
      mask??=armour.mask(renderer,kind,time,id);
      followEdge(active,mask,armour.scaleX(kind,width));
    }
    joins.push(active);
  }
  ctx.save();
  ctx.scale(scale,scale);
  if(!joins.length || !armour.drawFusion(ctx,renderer,kind,colour,width,time,id,joins))
    armour.drawHull(ctx,renderer,kind,colour,width,time,id);
  ctx.restore();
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

module.exports={surface,target,absorb,draw,collector,profile,followEdge};
