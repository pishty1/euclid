// Bake one loop of each distance field, so a full formation can be drawn
// below its text without a GPU readback per enemy or per frame.
const silver=require('./venture_silver.js');
const cols=8, rows=4, width=144, height=72, frames=cols*rows;
const shader=`
${silver}
@vertex fn metalVertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return vec4f(p*2.-1.,0.,1.);
}
fn fuse(a:f32,b:f32)->f32 {
  let k=max(0.,5.-abs(a-b));
  return min(a,b)-k*k/20.;
}
fn capsule(p:vec2f,span:f32,r:f32)->f32 {
  return length(vec2f(max(0.,abs(p.x)-span),p.y))-r;
}
fn triangle(p:vec2f)->f32 {
  return max(p.y-20.,dot(vec2f(abs(p.x),-p.y-27.),vec2f(0.68,0.733)));
}
@fragment fn metalLight(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let cell=floor(pixel.xy/vec2f(${width}.,${height}.));
  let p=pixel.xy-(cell+0.5)*vec2f(${width}.,${height}.);
  let kind=u32(cell.y)/${rows}u;
  let frame=u32(cell.x)+u32(cell.y)%${rows}u*${cols}u;
  let t=6.2831853*f32(frame)/${frames}.;
  let colours=array<vec3f,6>(
    vec3f(1.,0.62,0.12),vec3f(1.,0.2,0.36),vec3f(0.66,0.37,1.),
    vec3f(0.12,0.61,1.),vec3f(1.,0.83,0.23),vec3f(1.,0.25,0.78));
  let tint=colours[min(kind,5u)];
  let wave=sin(p.x*0.15+t)+0.68*cos(p.y*0.22-2.*t);
  let pulse=sin(t+p.x*0.038);
  let q=abs(p);
  var d=capsule(p,27.,19.);
  var glass=capsule(p,28.,12.6);
  if(kind==0u) {
    // A cruciform mass with two lobes breathing out of the keel.
    d=fuse(d,taper(q,vec2f(0.,10.),vec2f(0.,22.+1.6*pulse),13.,5.));
    d=fuse(d,length(q-vec2f(49.+3.*sin(t),0.))-4.);
  } else if(kind==1u) {
    d=fuse(d,taper(vec2f(q.x,p.y),vec2f(32.,9.),vec2f(54.,-14.+3.*pulse),9.,2.));
    d=fuse(d,length(vec2f(p.x,p.y-20.-2.*pulse))-5.);
  } else if(kind==2u) {
    d=fuse(d,taper(q,vec2f(34.,8.),vec2f(51.+2.*pulse,23.+2.*pulse),9.,2.8));
  } else if(kind==3u) {
    d=fuse(d,capsule(p,48.,6.));
    d=fuse(d,length(q-vec2f(0.,23.+2.*pulse))-5.6);
  } else if(kind==4u) {
    d=length(p*vec2f(0.46,1.))-24.;
    glass=d+7.;
  } else {
    d=triangle(p)+1.;
    glass=d+6.8;
  }
  // Satellites separate and then neck back into the molten rim.
  let centre=select(vec2f(56.,6.),vec2f(52.,17.),kind==5u);
  let orbit=centre+vec2f(5.*sin(t+0.05*p.x),4.*cos(t));
  d=fuse(d,length(vec2f(q.x,p.y)-orbit)-3.25);
  d=fuse(d,length(vec2f(q.x,p.y)-orbit-vec2f(5.,-5.))-1.6);
  d+=0.87*wave;
  let depth=max(d,-glass);
  let surface=depth+0.72*sin(0.26*p.x+0.24*p.y-2.*t);
  let slope=vec2f(dpdx(surface),dpdy(surface));
  // Last row group is a sphere lit from different angles. Counter-rotate
  // the sampling normal when a jet stretches along its velocity.
  if(kind==6u) {
    let n=vec2f(dot(p,vec2f(cos(t),-sin(t))),dot(p,vec2f(sin(t),cos(t))))/10.;
    let r=length(n);
    let metal=silver(10.*n,0.,n/max(r,0.01),r-1.,1.,0.,0.);
    let gleam=1.-smoothstep(0.04,0.2,length(n-vec2f(-0.34,-0.5)));
    let light=pow(metal*vec3f(0.92,0.84,0.83),vec3f(1.65))+gleam+0.18*smoothstep(0.82,1.,r);
    let alpha=1.-smoothstep(0.84,1.05,r);
    return vec4f(light*alpha,alpha);
  }
  let metal=(silver(p,t,slope,depth-0.5,5.5,0.,0.)+
             silver(p,t,slope,depth+0.5,5.5,0.,0.))*0.5;
  let rim=1.-smoothstep(0.,1.9,abs(depth));
  let chrome=pow(metal,vec3f(1.25))*mix(vec3f(1.),tint,0.56)+0.08*tint+rim*0.44*tint;
  let panel=vec3f(0.018,0.052,0.085)+tint*0.075*smoothstep(-12.,0.,glass);
  let cover=1.-smoothstep(-0.8,0.8,d);
  return vec4f(mix(panel,chrome,smoothstep(-0.6,0.6,glass))*cover,cover);
}`;

async function bake(device,format) {
  const module=device.createShaderModule({code:shader});
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'metalVertex'},
    fragment:{module,entryPoint:'metalLight',targets:[{format}]}
  });
  const target=document.createElement('canvas');
  target.width=width*cols; target.height=height*rows*7;
  const context=target.getContext('webgpu');
  context.configure({device,format,alphaMode:'premultiplied'});
  const encoder=device.createCommandEncoder();
  const pass=encoder.beginRenderPass({colorAttachments:[{
    view:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',
    clearValue:{r:0,g:0,b:0,a:0}
  }]});
  pass.setPipeline(pipeline);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  // WebGPU's current texture expires on presentation. Keep a small 2D copy.
  const sheet=document.createElement('canvas');
  sheet.width=target.width; sheet.height=target.height;
  sheet.getContext('2d').drawImage(target,0,0);
  context.unconfigure();
  return sheet;
}

function frameIndex(phase) {
  return (Math.floor(phase*frames)%frames+frames)%frames;
}
function tile(ctx,sheet,kind,phase,w,h) {
  const index=frameIndex(phase);
  const x=(index%cols)*width, y=(kind*rows+Math.floor(index/cols))*height;
  if(kind===6) {
    ctx.drawImage(sheet,x+width/2-11,y+height/2-11,22,22,-1.1,-1.1,2.2,2.2);
  } else ctx.drawImage(sheet,x,y,width,height,-w/2,-h/2,w,h);
}

function scaleX(kind,labelWidth) {
  return kind>=4?labelWidth/106:Math.max(0.86,labelWidth/82);
}

function phaseAt(time,id) { return time*0.53+id*0.38197; }

function drawHull(ctx,renderer,kind,colour,labelWidth,time,id) {
  const phase=phaseAt(time,id);
  const scale=scaleX(kind,labelWidth);
  if (renderer?.armour) {
    tile(ctx,renderer.armour,kind,phase,width*scale,height);
    return;
  }
  // Animated gradient and rounded lobes for Canvas-only devices.
  ctx.save();
  ctx.scale(scale,1);
  const t=phase*2*Math.PI, pulse=Math.sin(t);
  const g=ctx.createLinearGradient(-17,-24,17,24);
  const seam=0.47+0.08*pulse;
  g.addColorStop(0,'#122536');g.addColorStop(0.1,colour);g.addColorStop(0.18,'#fff');
  g.addColorStop(0.24,'#264662');
  g.addColorStop(seam-0.08,colour); g.addColorStop(seam,'#0c2234');
  g.addColorStop(0.71,colour); g.addColorStop(0.86,'#fff'); g.addColorStop(1,'#1e3439');
  ctx.fillStyle=g;ctx.strokeStyle=colour;ctx.lineWidth=1.3;
  function lobe(x,y,rx,ry,angle=0) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI);ctx.fill();
  }
  if(kind===0) lobe(0,0,12,27+2*pulse);
  if(kind===3) {
    lobe(0,0,55,8);
    for(const sign of [-1,1]) lobe(0,sign*(23+2*pulse),7,6);
  }
  for(const sign of [-1,1]) {
    if(kind===1) lobe(sign*40,-2,20,8,-sign*0.65);
    if(kind===2) for(const j of [-1,1]) lobe(sign*40,j*13,18,7,j*sign*0.69);
    lobe(sign*(53+5*pulse),kind===5?17:5+3*Math.cos(t),3,3);
  }
  for(const inset of [0,6]) {
    ctx.beginPath();
    if(kind===4) ctx.ellipse(0,0,52-inset,24-inset,0,0,2*Math.PI);
    else if(kind===5) {
      ctx.moveTo(0,-29+1.5*inset);ctx.lineTo(53-2.3*inset,21-inset);
      ctx.lineTo(-53+2.3*inset,21-inset);ctx.closePath();
    } else {
      const h=19-inset+(inset?0:pulse);
      ctx.roundRect(-46+inset,-h,92-2*inset,2*h,h);
    }
    if(inset)ctx.fillStyle='#06131d';
    ctx.fill();ctx.stroke();
  }
  ctx.restore();
}

// Cache just the alpha coverage of a normalised hull, lazily on a near
// miss or contact. The same shape includes fins and excludes empty corners.
// A separate key keeps the fallback masks valid during shader startup.
function mask(renderer,kind,time,id) {
  const frame=frameIndex(phaseAt(time,id));
  const key=(kind+(renderer.armour?6:0))*frames+frame;
  const masks=renderer.masks??=new Map();
  if(masks.has(key))return masks.get(key);
  if(!renderer.maskContext) {
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    renderer.maskContext=canvas.getContext('2d',{willReadFrequently:true});
    renderer.maskContext.translate(width/2,height/2);
  }
  const ctx=renderer.maskContext;
  ctx.clearRect(-width/2,-height/2,width,height);
  drawHull(ctx,renderer,kind,'#fff',kind>=4?106:82,(frame+0.5)/(frames*0.53),0);
  const data=ctx.getImageData(0,0,width,height).data;
  const alpha=new Uint8Array(width*height);
  for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3];
  const result={width,height,alpha};
  masks.set(key,result);
  return result;
}

function drop(ctx,renderer,x,y,angle,r,stretch,colour,heading=0) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(r*stretch,r/stretch);
  if(renderer?.armour) {
    tile(ctx,renderer.armour,6,(angle+heading)/(2*Math.PI)+0.5/frames);
  } else {
    const g=ctx.createLinearGradient(0,-1,0,1);
    g.addColorStop(0,colour);g.addColorStop(0.27,'#fff');g.addColorStop(0.45,'#182839');
    g.addColorStop(0.8,colour);g.addColorStop(1,'#fff');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();
  }
  ctx.strokeStyle=colour;ctx.lineWidth=0.14;
  ctx.beginPath();ctx.arc(0,0,0.93,0,2*Math.PI);ctx.stroke();
  ctx.restore();
}

module.exports={bake,drawHull,scaleX,mask,drop};
