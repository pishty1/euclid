// Live liquid surfaces. Only the undeformed collision silhouettes and a
// single reflection for spherical drops are static.
const silver=require('./venture_silver.js');
const fluid=require('./venture_fluid.js');
const width=144, height=72, kinds=6, sphere=44;
const patchWidth=240, patchHeight=128, samples=2;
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
fn colour(kind:u32)->vec3f {
  let colours=array<vec3f,6>(
    vec3f(1.,0.62,0.12),vec3f(1.,0.2,0.36),vec3f(0.66,0.37,1.),
    vec3f(0.12,0.61,1.),vec3f(1.,0.83,0.23),vec3f(1.,0.25,0.78));
  return colours[min(kind,5u)];
}
fn hull(p:vec2f,kind:u32)->vec2f {
  let q=abs(p);
  var d=capsule(p,27.,19.);
  var glass=capsule(p,28.,12.6);
  if(kind==0u) {
    d=fuse(d,taper(q,vec2f(0.,10.),vec2f(0.,22.),13.,5.));
    d=fuse(d,length(q-vec2f(49.,0.))-4.);
  } else if(kind==1u) {
    d=fuse(d,taper(vec2f(q.x,p.y),vec2f(32.,9.),vec2f(54.,-14.),9.,2.));
    d=fuse(d,length(vec2f(p.x,p.y-20.))-5.);
  } else if(kind==2u) {
    d=fuse(d,taper(q,vec2f(34.,8.),vec2f(51.,23.),9.,2.8));
  } else if(kind==3u) {
    d=fuse(d,capsule(p,48.,6.));
    d=fuse(d,length(q-vec2f(0.,23.))-5.6);
  } else if(kind==4u) {
    d=length(p*vec2f(0.46,1.))-24.;
    glass=d+7.;
  } else {
    d=triangle(p)+1.;
    glass=d+6.8;
  }
  // Keep the side lobes attached. Only actual debris floats free.
  let lobe=select(vec2f(47.,4.),vec2f(48.,17.),kind==5u);
  d=fuse(d,length(vec2f(q.x,p.y)-lobe)-3.25);
  return vec2f(d,glass);
}
fn illuminate(p:vec2f,flow:f32,d:f32,glass:f32,tint:vec3f,density:f32)->vec4f {
  // Round the junction between the inner and outer lips. A sharp max
  // flips the reflection across a single pixel when the metal moves.
  let depth=0.5*(d-glass+sqrt((d+glass)*(d+glass)+1.44));
  // A stationary environment. Only the surface slope and local shear
  // change the reflection, even when a neighbour disturbs the liquid.
  let surface=depth+0.46*flow;
  let slope=density*vec2f(dpdx(surface),dpdy(surface));
  let metal=(silver(p,flow,slope,depth-0.5,5.5,0.,0.)+
             silver(p,flow,slope,depth+0.5,5.5,0.,0.))*0.5;
  let rim=1.-smoothstep(0.,1.9,abs(depth));
  let chrome=pow(metal,vec3f(1.25))*mix(vec3f(1.),tint,0.56)+0.08*tint+rim*0.44*tint;
  let panel=vec3f(0.018,0.052,0.085)+tint*0.075*smoothstep(-12.,0.,glass);
  let cover=1.-smoothstep(-0.8,0.8,d);
  return vec4f(mix(panel,chrome,smoothstep(-0.6,0.6,glass))*cover,cover);
}
fn dropLight(n:vec2f)->vec3f {
  let r=length(n);
  let metal=silver(10.*n,0.,n/max(r,0.01),r-1.,1.,0.,0.);
  let gleam=1.-smoothstep(0.04,0.2,length(n-vec2f(-0.34,-0.5)));
  return pow(metal*vec3f(0.92,0.84,0.83),vec3f(1.65))+gleam+0.18*smoothstep(0.82,1.,r);
}
// Reference masks are generated once from the exact same distance field
// as the visible hulls. The last strip holds one stationary chrome sphere.
@fragment fn reference(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let kind=u32(pixel.y)/${height}u;
  if(kind==${kinds}u){
    let n=(pixel.xy-vec2f(${sphere/2}.,${kinds*height+sphere/2}.))/20.;
    let alpha=1.-smoothstep(0.92,1.05,length(n));
    return vec4f(dropLight(n)*alpha,alpha);
  }
  let p=pixel.xy-vec2f(${width/2}.,(f32(kind)+0.5)*${height}.);
  return vec4f(1.-smoothstep(-0.8,0.8,hull(p,kind).x));
}

// Shade the joined surface once so reflections cross the neck without a seam.
struct Contact {
  anchor:vec4f, // position, normal
  bead:vec4f,   // lift, tangential radius, normal radius, neck
  source:vec4f  // incident tint, exposed fraction
}
struct Fusion { info:vec4f, elevation:array<f32,${fluid.cells}>, flux:array<f32,${fluid.cells}>, contacts:array<Contact> }
@group(0) @binding(0) var<storage,read> fusion:Fusion;

fn unionSmooth(a:f32,b:f32,r:f32)->f32 {
  let k=max(0.,r-abs(a-b));
  return min(a,b)-k*k/(4.*r);
}

@fragment fn coalesce(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let info=fusion.info;
  let kind=u32(info.x);
  let pos=pixel.xy/${samples}.-vec2f(${patchWidth/2}.,${patchHeight/2}.);
  let p=vec2f(pos.x/info.z,pos.y);
  // Sample the simulated free surface along the same elliptical coordinate
  // as the collision mask. Its changing slope also bends the reflections.
  let a=atan2(p.y*${fluid.aspect},p.x)*${fluid.cells}./6.2831853+${fluid.cells}.;
  let k=u32(floor(a));
  let wave=mix(fusion.elevation[k%${fluid.cells}u],fusion.elevation[(k+1u)%${fluid.cells}u],fract(a));
  let flow=mix(fusion.flux[k%${fluid.cells}u],fusion.flux[(k+1u)%${fluid.cells}u],fract(a));
  let normal=normalize(vec2f(p.x,p.y*${fluid.aspect}*${fluid.aspect}));
  let base=hull(p-normal*5.*tanh(wave/5.),kind);
  var d=base.x;
  var tint=colour(kind);
  var beadLight=vec4f(0.);
  for(var i=0u;i<u32(info.w);i++){
    let j=fusion.contacts[i];
    let q=pos-j.anchor.xy;
    let n=j.anchor.zw;
    let v=dot(q,n);
    let u=dot(q,vec2f(-n.y,n.x));
    let b=j.bead;
    if(b.z>0.08){
      let k=max(0.4,b.w);
      let ellipse=(length(vec2f(u/b.y,(v-b.x)/b.z))-1.)*b.z;
      // Keep the bridge rooted in the animated edge, including on a fin.
      let stem=taper(vec2f(u,v),vec2f(0.,-4.),vec2f(0.,max(0.,b.x)),0.78*k,0.57*k);
      let liquid=unionSmooth(ellipse,stem,k);
      let join=unionSmooth(d,liquid,1.24*k);
      d=mix(d,join,smoothstep(0.,0.85,b.z));
      let weight=(1.-smoothstep(-k,k,liquid))*j.source.a;
      tint=mix(tint,j.source.rgb,weight);
      // Retain the approaching sphere's reflection on its exposed cap.
      let cap=smoothstep(0.,b.z,v)*weight*weight;
      if(cap>beadLight.a){
        let normal=n*((v-b.x)/b.z)+vec2f(-n.y,n.x)*(u/b.y);
        beadLight=vec4f(dropLight(normal),cap);
      }
    }
  }
  // The local slope and current both travel with the simulated metal.
  let metal=illuminate(p,0.6*wave+1.4*tanh(flow/80.),d,base.y,tint,${samples}.);
  return vec4f(mix(metal.rgb,beadLight.rgb*metal.a,beadLight.a),metal.a);
}`;

async function prepare(device,format,renderer) {
  const module=device.createShaderModule({code:shader});
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'metalVertex'},
    fragment:{module,entryPoint:'reference',targets:[{format}]}
  });
  const target=document.createElement('canvas');
  target.width=width; target.height=height*kinds+sphere;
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
  const masks=document.createElement('canvas');
  masks.width=width; masks.height=height*kinds;
  masks.getContext('2d').drawImage(target,0,0);
  const ball=document.createElement('canvas');
  ball.width=ball.height=sphere;
  ball.getContext('2d').drawImage(target,0,-height*kinds);
  context.unconfigure();
  const live=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'metalVertex'},
    fragment:{module,entryPoint:'coalesce',targets:[{format}]}
  });
  if(!renderer.stopped) {
    target.width=patchWidth*samples;target.height=patchHeight*samples;
    context.configure({device,format,alphaMode:'premultiplied'});
    renderer.fusion={target,context,live,masks,ball};
  }
}

function scaleX(kind,labelWidth) {
  return kind>=4?labelWidth/106:Math.max(0.86,labelWidth/82);
}

function canvasHull(ctx,kind,colour,flow) {
  ctx.save();
  const g=ctx.createLinearGradient(-17,-24,17,24);
  const seam=0.47+0.08*Math.tanh((flow?.flux[fluid.cells/4]||0)/60);
  g.addColorStop(0,'#122536');g.addColorStop(0.1,colour);g.addColorStop(0.18,'#fff');
  g.addColorStop(0.24,'#264662');
  g.addColorStop(seam-0.08,colour); g.addColorStop(seam,'#0c2234');
  g.addColorStop(0.71,colour); g.addColorStop(0.86,'#fff'); g.addColorStop(1,'#1e3439');
  ctx.fillStyle=g;ctx.strokeStyle=colour;ctx.lineWidth=1.3;
  function lobe(x,y,rx,ry,angle=0) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI);ctx.fill();
  }
  if(kind===0) lobe(0,0,12,27);
  if(kind===3) {
    lobe(0,0,55,8);
    for(const sign of [-1,1]) lobe(0,sign*(23),7,6);
  }
  for(const sign of [-1,1]) {
    if(kind===1) lobe(sign*40,-2,20,8,-sign*0.65);
    if(kind===2) for(const j of [-1,1]) lobe(sign*40,j*13,18,7,j*sign*0.69);
    lobe(sign*(kind===5?48:47),kind===5?17:4,3,3);
  }
  for(const inset of [0,6]) {
    ctx.beginPath();
    if(kind===4) ctx.ellipse(0,0,52-inset,24-inset,0,0,2*Math.PI);
    else if(kind===5) {
      ctx.moveTo(0,-29+1.5*inset);ctx.lineTo(53-2.3*inset,21-inset);
      ctx.lineTo(-53+2.3*inset,21-inset);ctx.closePath();
    } else {
      const h=19-inset;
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
function mask(renderer,kind) {
  const key=kind+(renderer.fusion?kinds:0);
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
  if(renderer.fusion)ctx.drawImage(renderer.fusion.masks,-width/2,-height/2-kind*height);
  else canvasHull(ctx,kind,'#fff');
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
  if(renderer?.fusion) {
    // Keep the light world-aligned at any angle inside the stretched drop.
    ctx.rotate(-angle-heading);
    ctx.drawImage(renderer.fusion.ball,-1.1,-1.1,2.2,2.2);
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

// The scratch target and upload buffer are reused across ships and frames.
function drawFusion(ctx,renderer,kind,colour,labelWidth,joins,flow) {
  const f=renderer.fusion, device=renderer.device;
  if(!f || renderer.stopped) {
    canvasJoin(ctx,joins,colour);
    if(!renderer.liquidCanvas) {
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const source=canvas.getContext('2d',{willReadFrequently:true});
      source.translate(width/2,height/2);
      renderer.liquidCanvas={source,result:source.createImageData(width,height)};
    }
    const {source,result}=renderer.liquidCanvas;
    source.clearRect(-width/2,-height/2,width,height);
    canvasHull(source,kind,colour,flow);
    const base=source.getImageData(0,0,width,height);
    fluid.warp(flow,width,height,base.data,result.data,4);
    source.putImageData(result,0,0);
    ctx.save();
    ctx.scale(scaleX(kind,labelWidth),1);
    ctx.drawImage(source.canvas,-width/2,-height/2);
    ctx.restore();
    return;
  }
  const start=4+2*fluid.cells;
  const count=start+joins.length*12;
  if(!f.data || f.data.length<count) {
    if(f.buffer)f.buffer.destroy();
    f.data=new Float32Array(Math.max(start+12*12,count*2));
    f.buffer=device.createBuffer({size:f.data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    f.group=device.createBindGroup({layout:f.live.getBindGroupLayout(0),
      entries:[{binding:0,resource:{buffer:f.buffer}}]});
  }
  f.data.set([kind,0,scaleX(kind,labelWidth),joins.length]);
  f.data.set(flow.height,4);
  f.data.set(flow.flux,4+fluid.cells);
  for(let i=0;i<joins.length;i++) {
    const j=joins[i];
    f.data.set([j.x,j.y,j.nx,j.ny,j.lift,j.spread,j.thickness,j.bridge,
      ...j.colour,j.tint],start+i*12);
  }
  device.queue.writeBuffer(f.buffer,0,f.data,0,count);
  const encoder=device.createCommandEncoder();
  const pass=encoder.beginRenderPass({colorAttachments:[{
    view:f.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',
    clearValue:{r:0,g:0,b:0,a:0}
  }]});
  // A joined bead can extend beyond the hull. Otherwise restrict shading
  // to the actual footprint, including a margin for surface displacement.
  if(!joins.length) {
    const w=Math.min(patchWidth/2,Math.ceil(width/2*scaleX(kind,labelWidth)));
    pass.setScissorRect((patchWidth/2-w)*samples,(patchHeight-height)/2*samples,
      2*w*samples,height*samples);
  }
  pass.setPipeline(f.live);
  pass.setBindGroup(0,f.group);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  ctx.drawImage(f.target,-patchWidth/2,-patchHeight/2,patchWidth,patchHeight);
}

function canvasJoin(ctx,joins,colour) {
  for(const j of joins) {
    if(j.thickness<0.1)continue;
    const a=j.spread, b=j.thickness, y=j.lift;
    const k=Math.max(0.25,j.bridge);
    ctx.save();
    ctx.translate(j.x,j.y);
    ctx.rotate(Math.atan2(-j.nx,j.ny));
    // A flared meniscus and the lobe share a single reflective gradient.
    const g=ctx.createLinearGradient(-a,0,a,0);
    const tint='rgb('+j.colour.map(v=>Math.round(255*v)).join(',')+')';
    g.addColorStop(0,colour);g.addColorStop(0.25,'#f2ffff');
    g.addColorStop(0.48,'#142e46');g.addColorStop(0.72,colour);
    g.addColorStop(0.92,'#efffff');g.addColorStop(1,colour);
    ctx.fillStyle=g;
    ctx.beginPath();
    ctx.moveTo(-k*1.8,-4);
    ctx.bezierCurveTo(-k,1,-k*0.55,y-b*0.74,-a*0.8,y-b*0.6);
    ctx.ellipse(0,y,a,b,0,Math.PI+0.644,-0.644,true);
    ctx.bezierCurveTo(k*0.55,y-b*0.74,k,1,k*1.8,-4);
    ctx.fill();
    // Blend out the incident tint as the bead joins the recipient.
    ctx.globalAlpha=0.43*j.tint;
    ctx.fillStyle=tint;ctx.fill();
    ctx.restore();
  }
}

module.exports={prepare,scaleX,mask,drop,drawFusion};
