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

function flight(ctx,renderer,heading,op,player,power,length,u,colour) {
  const count=player?1:[3,1,4,2][op];
  const radius=player?8.1*power:op===1?7.4:5.6;
  const pinch=Math.min(1,(1-u)*7);
  for(let i=0;i<count;i++) {
    const at=t=>path(op,player,power,i,length,t);
    const head=at(u), prev=at(u-0.002);
    const angle=Math.atan2(head.y-prev.y,head.x-prev.x);
    const stretch=0.79+pinch*(0.63+0.15*Math.sin(20*u)+Math.min(0.36,length/1400));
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

// The simulation and paint pass sample exactly the same secondary spray.
function spray(i,seed,power,age) {
  const a=Math.sin(i*2.39996+seed), b=Math.sin(i*5.47+seed);
  const life=0.36+0.18*b;
  if(age>=life)return;
  const speed=(230+136*b)*power;
  const angle=(i%2?1:-1)*(1.52+0.75*(1+a));
  const travel=speed*(1-Math.exp(-age*3.3))/3.3;
  const x=Math.cos(angle)*travel, y=Math.sin(angle)*travel;
  const radius=(2.2+1.12*Math.cos(i*4.19+seed))*Math.min(1,(life-age)*9);
  return {x,y,angle,radius};
}

function inset(dx,dy) {
  const distance=Math.hypot(dx,dy);
  return Math.min(distance*0.45,distance/(Math.hypot(dx/42,dy/19)||1));
}

function splash(ctx,renderer,heading,age,power,colour,seed,absorbed) {
  // Work in the incoming frame. The slug flattens along the tangent,
  // throws a pair of lateral sheets, then recoils back towards its source.
  if(age<0 || age>=0.55)return;
  const lamella=Math.max(0,1-age/0.125);
  if(lamella>0)drop(ctx,renderer,-age*42,0,Math.PI/2,8*power*lamella,2.1,colour,heading);
  for(let i=0;i<20;i++) {
    if(absorbed & (1<<i))continue;
    const bead=spray(i,seed,power,age);
    if(!bead)continue;
    const {x,y,angle,radius}=bead;
    if(i<7 && age<0.105)neck(ctx,0,0,x,y,4.8*(1-age/0.105),colour);
    drop(ctx,renderer,x,y,angle,radius,1+1.55*Math.exp(-age*16),colour,heading);
  }
}

function draw(ctx,renderer,sx,sy,tx,ty,age,duration,op,kind,power,wreck) {
  const player=kind==='hit', shield=kind==='ship-hit';
  const dx=tx-sx, dy=ty-sy;
  const distance=Math.hypot(dx,dy);
  const colour=player?(power>1.2?'#e29fff':power>1?'#8bdaff':'#65ffdf'):palette[op];
  // Keep the physics origin at the hull centre but land on its near face.
  const length=distance-(player?inset(dx,dy):0);
  ctx.save();
  const heading=Math.atan2(dy,dx);
  ctx.translate(sx,sy);ctx.rotate(heading);
  if(!shield && age<duration)flight(ctx,renderer,heading,op,player,power,length,age/duration,colour);
  else {
    ctx.translate(length,0);
    splash(ctx,renderer,heading,shield?age:age-duration,power,colour,tx*0.3+ty,wreck?.absorbed);
  }
  ctx.restore();
}
module.exports={path,draw,neck,spray,inset};
