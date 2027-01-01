// Each level of a formation owns its liquid. Joins use local coordinates
// so the captured bead stays attached as the recipient moves or resizes.
const armour=require('./venture_armour.js');
const fluid=require('./venture_fluid.js');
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
// In this top-down simulation a parcel of unit thickness rounds up
// to a bead with a smaller projected radius. Use the same conversion
// for fracture, free drops and the volume deposited back into a hull.
const contraction=0.84;
function surface() {return {area:0,base:0,joins:[]};}
function volume(metal) {
  return metal.base+metal.area/(contraction*contraction);
}

// Reserve the area once on contact. Transfer it gradually as the exposed
// lobe drains into the rim. No whole-ship oscillation or sudden size jump.
function shape(metal,time) {
  if(!metal.base)return 1;
  let area=metal.area;
  for(const j of metal.joins) {
    const progress=clamp((time-j.time)/j.duration,0,1);
    area-=Math.PI*j.r*j.r*(1-smooth(progress));
  }
  // Area follows mass. Above 40% linear growth additional mercury
  // increases thickness so neighbouring equations stay readable.
  return Math.min(1.4,Math.sqrt(1+Math.max(0,area)/(metal.base*contraction**2)));
}

function target(renderer,metal,kind,width,id,x,oldY,y,time,dt) {
  const scale=shape(metal,time);
  return {metal,x,y,time,dt,dy:y-oldY,sx:scale*armour.scaleX(kind,width),sy:scale,
          mask:()=>armour.mask(renderer,kind,time,id)};
}

// Reuse one deformed mask for all approaching drops in a physics tick.
// Never write into the shared rest mask. A second drop can land on the
// exposed cap of a previous one, before it finishes draining.
function wetMask(h,time) {
  const base=h.mask();
  const f=fluid.advance(h.metal.flow,time);
  if(!f)return base;
  if(h.wet?.tick===f.tick && h.wet.count===h.metal.joins.length)return h.wet;
  const {width,height}=base;
  const alpha=h.metal.coverage??=new Uint8ClampedArray(width*height);
  fluid.warp(f,width,height,base.alpha,alpha,1);
  const wet={width,height,alpha,tick:f.tick,count:h.metal.joins.length};
  const scale=h.sx/h.sy;
  const caps=[];
  for(const j of h.metal.joins) {
    const cap=profile(j,time);
    if(!cap || cap.thickness<0.5)continue;
    followEdge(cap,wet,scale);
    caps.push(cap);
  }
  for(const {x,y,nx,ny,lift,spread,thickness} of caps) {
    const cx=(width-1)/2+(x+nx*lift)/scale, cy=(height-1)/2+y+ny*lift;
    for(let row=Math.max(0,Math.ceil(cy-spread));row<=Math.min(height-1,cy+spread);row++) {
      for(let col=Math.max(0,Math.ceil(cx-spread/scale));col<=Math.min(width-1,cx+spread/scale);col++) {
        const dx=(col-cx)*scale, dy=row-cy;
        if(((dy*nx-dx*ny)/spread)**2+((dx*nx+dy*ny)/thickness)**2<=1)
          alpha[row*width+col]=255;
      }
    }
  }
  return h.wet=wet;
}

// Sweep against the moving silhouette, using radius in screen pixels.
// Only request the cached mask after the short segment reaches the hull.
function contact(h,x0,y0,x1,y1,r,lag,step) {
  const movement=h.dt?h.dy/h.dt:0;
  const localX=x0-h.x, localY=y0-h.y+movement*(lag+step);
  const dx=x1-x0, dy=y1-y0-movement*step;
  if(Math.abs(localX)>72*h.sx+r+Math.abs(dx) ||
     Math.abs(localY)>36*h.sy+r+Math.abs(dy))return;
  const {width,height,alpha}=wetMask(h,h.time-lag-step);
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
  // Freeze the rest volume on first contact. Breathing of the animated
  // outline must not change how much metal this ship holds.
  if(!metal.base) {
    const mask=recipient.mask();
    mask.coverage??=mask.alpha.reduce((sum,a)=>sum+a,0)/255;
    metal.base=mask.coverage*recipient.sx;
  }
  metal.area+=Math.PI*r*r;
  const {nx,ny,normal,tangent}=first;
  const radius=r/recipient.sy;
  // A larger bead has a longer capillary time. Bound the range to keep
  // small spray visible and to handle simultaneous special attacks.
  const duration=clamp(0.13+0.012*radius**1.5,0.15,0.49);
  const pressure=normal/(normal+170);
  const slip=clamp(tangent*0.062,-radius*1.4,radius*1.4);
  const stamp=time-lag-step*(1-first.u);
  const x=first.x/recipient.sy-radius*nx,y=first.y/recipient.sy-radius*ny;
  const flow=metal.flow??=fluid.create(stamp);
  fluid.strike(flow,stamp,x*recipient.sy/recipient.sx,y,radius,normal/recipient.sy,tangent/recipient.sy);
  recipient.wet=null;
  metal.joins=metal.joins.filter(j=>stamp-j.time<j.duration);
  metal.joins.push({x,y,
    nx,ny,r,radius,duration,pressure,slip,colour:rgb(colour),time:stamp});
  return true;
}

// The attached cap flattens and recoils on its own capillary timescale.
// Once drained, only the independently integrated surface keeps moving.
function profile(j,time) {
  const age=time-j.time;
  if(age<0 || age>=j.duration)return;
  const u=clamp(age/j.duration,0,1), drain=smooth(u);
  const r=j.radius;
  // Damped quadrupole mode. Faster impacts excite a larger squeeze.
  const compression=(0.24+0.62*j.pressure)*Math.sin(2*Math.PI*u)*Math.exp(-3.6*u);
  const slip=j.slip*(1-Math.exp(-age*19));
  // The contact patch recoils as the remaining cap loses volume.
  const spread=r*(1+compression+0.28*drain)*(1-drain)**0.25;
  const thickness=r*r*(1-drain)/Math.max(0.001,spread);
  const lift=r*(1-1.42*drain-0.93*compression);
  const bridge=r*(0.12+0.88*Math.sqrt(Math.min(1,u*4)))*(1-drain);
  return {x:j.x-j.ny*slip,y:j.y+j.nx*slip,nx:j.nx,ny:j.ny,
    lift,spread,thickness,bridge,colour:j.colour,tint:1-drain};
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

  // A bead caught by another bead first takes its slope, then turns to
  // meet the underlying liquid. Average coverage across the footprint to
  // avoid flickering as an individual edge pixel moves.
  const radius=Math.max(4,Math.min(9,j.spread||4));
  const col=cx+j.x/scale, row=cy+j.y;
  let nx=0,ny=0;
  for(let y=Math.max(0,Math.ceil(row-radius));y<=Math.min(height-1,row+radius);y++) {
    for(let x=Math.max(0,Math.ceil(col-radius/scale));x<=Math.min(width-1,col+radius/scale);x++) {
      const u=(col-x)*scale, v=row-y;
      const w=mask.alpha[y*width+x]*Math.max(0,1-(u*u+v*v)/(radius*radius));
      nx+=u*w;ny+=v*w;
    }
  }
  const len=Math.hypot(nx,ny);
  if(len>1 && nx*j.nx+ny*j.ny>0) {
    const turn=smooth(clamp((1-j.tint)*3.5,0,1));
    nx=j.nx*(1-turn)+nx*turn/len;
    ny=j.ny*(1-turn)+ny*turn/len;
    const norm=Math.hypot(nx,ny);
    j.nx=nx/norm;j.ny=ny/norm;
  }
}

function draw(ctx,renderer,metal,kind,colour,width,time,id) {
  const scale=shape(metal,time);
  const flow=fluid.advance(metal.flow,time);
  const joins=[];
  let mask;
  for(const j of metal.joins) {
    const active=profile(j,time);
    if(!active)continue;
    if(active.thickness>0.08) {
      if(!mask) {
        const base=armour.mask(renderer,kind,time,id);
        mask=base;
        if(flow) {
          const alpha=metal.coverage??=new Uint8ClampedArray(base.width*base.height);
          fluid.warp(flow,base.width,base.height,base.alpha,alpha,1);
          mask={width:base.width,height:base.height,alpha};
        }
      }
      followEdge(active,mask,armour.scaleX(kind,width));
    }
    joins.push(active);
  }
  ctx.save();
  ctx.scale(scale,scale);
  if(!flow && !joins.length)
    armour.drawHull(ctx,renderer,kind,colour,width,time,id);
  else armour.drawFusion(ctx,renderer,kind,colour,width,time,id,joins,flow);
  ctx.restore();
}

module.exports={surface,shape,volume,contraction,target,absorb,draw,profile,followEdge};
