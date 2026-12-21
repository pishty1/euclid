// Transparent combat layer: enemies, text, and gameplay stay in Quil.
const shader=`
struct Settings { viewport: vec2f, hit: f32, gain: f32, shield: vec4f, impact: vec2f, motion: vec2f }
struct Effect { ends: vec4f, info: vec4f }
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<storage,read> effects: array<Effect>;
struct Vertex { @builtin(position) position: vec4f, @location(0) uv: vec2f,
 @location(1) info: vec4f, @location(2) extra: vec2f }
fn clip(p:vec2f)->vec4f { return vec4f(p/settings.viewport.xy*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.); }
fn corner(i:u32)->vec2f {
 var c=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(-1.,1.),vec2f(-1.,1.),vec2f(1.,-1.),vec2f(1.,1.)); return c[i];
}
fn tint(op:f32)->vec3f {
 if(op<0.5){return vec3f(1.,0.7,0.3);} if(op<1.5){return vec3f(1.,0.35,0.5);}
 if(op<2.5){return vec3f(0.72,0.5,1.);} return vec3f(0.3,0.77,1.);
}
// A small patch around the player, in game pixels. The shield is a
// rippling tube with beads that merge into it as they orbit.
@vertex fn shieldVertex(@builtin(vertex_index) i:u32)->Vertex {
 let s=settings.shield;
 var v:Vertex;
 v.uv=corner(i)*56.;
 v.position=clip(s.xy+v.uv);
 v.info=vec4f(s.zw,settings.hit,settings.gain);
 v.extra=settings.impact.xy;
 return v;
}
fn bead(d:f32, p:vec2f, angle:f32, orbit:f32, size:f32)->f32 {
 let drop=length(p-orbit*vec2f(cos(angle),sin(angle)))-size;
 let bridge=max(0.,4.-abs(d-drop));
 return min(d,drop)-bridge*bridge/16.;
}
// Reflect a dark horizon, soft sky and strip lights in the curved surface.
fn silver(p:vec2f,t:f32,slope:vec2f,depth:f32,width:f32,gain:f32,hit:f32)->vec3f {
 let edge=clamp(1.+depth/width,0.,1.);
 let normal=normalize(vec3f(slope*edge+0.09*sin(p.yx*0.42+t),sqrt(max(0.02,1.-edge*edge))));
 let ray=reflect(vec3f(0.,0.,-1.),normal);
 let h=ray.y+0.24*ray.x+0.12*sin(ray.x*5.+t);
 var metal=mix(vec3f(0.31,0.47,0.62),vec3f(0.97,1.,1.),smoothstep(-1.,-0.14,h));
 metal=mix(metal,vec3f(0.035,0.08,0.15),smoothstep(-0.14,0.015,h));
 metal+=vec3f(0.45,0.84,0.87)*smoothstep(0.1,0.95,h);
 metal+=0.75*(1.-smoothstep(0.04,0.16,abs(ray.x+0.45*ray.z)));
 metal+=vec3f(0.52,1.,0.9)*(0.35*edge*edge+gain*0.45);
 metal=mix(metal,vec3f(1.,0.45,0.29),hit*0.68);
 return metal;
}
@fragment fn mercury(v:Vertex)->@location(0) vec4f {
 let p=v.uv;
 let r=max(length(p),0.01);
 let a=atan2(p.y,p.x);
 let t=v.info.x;
 let hit=v.info.z;
 let gain=v.info.w;
 let wave=sin(3.*a-2.3*t)+0.65*sin(5.*a+1.6*t);
 let ripple=hit*cos(8.*dot(p/r,v.extra)-22.*(1.-hit));
 let radius=36.+1.4*wave+3.2*ripple+2.*gain;
 let width=3.5+1.25*sin(2.*a+t)+0.65*wave+gain;
 var d=abs(r-radius)-width;
 d=bead(d,p,0.86*t,43.+4.*sin(t*2.2),3.8);
 d=bead(d,p,0.86*t-0.22,44.+4.*sin(t*2.2-0.7),1.8);
 d=bead(d,p,3.4-0.67*t,43.+4.*cos(t*1.7),2.9);
 // Derivatives follow both the waves and the liquid joins.
 let slope=vec2f(dpdx(d),dpdy(d));
 // Average across the tube to soften subpixel reflection bands.
 let metal=(silver(p,t,slope,d-0.32,width,gain,hit)
           +silver(p,t,slope,d,width,gain,hit)
           +silver(p,t,slope,d+0.32,width,gain,hit))/3.;
 let cover=1.-smoothstep(-0.65,0.65,d);
 let glow=0.24*exp(-0.24*abs(d));
 return vec4f(mix(vec3f(0.2,0.95,0.86),metal,cover),max(cover,glow)*v.info.y);
}
// The hull itself is a distance field. Fuse a tapered keel and swept
// wings, then light the surface with the same reflections as the shield.
@vertex fn shipVertex(@builtin(vertex_index) i:u32)->Vertex {
 let s=settings.shield;
 let angle=settings.motion.x;
 let kick=settings.motion.y;
 var v:Vertex;
 v.uv=corner(i)*32.;
 let local=v.uv+vec2f(0.,kick*4.);
 let right=vec2f(cos(angle),sin(angle));
 v.position=clip(s.xy+right*local.x+vec2f(-right.y,right.x)*local.y);
 v.info=vec4f(s.z,kick,settings.hit,settings.gain);
 v.extra=vec2f(0.);
 return v;
}
fn taper(p:vec2f,a:vec2f,b:vec2f,ra:f32,rb:f32)->f32 {
 let ab=b-a;
 let h=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
 return length(p-a-h*ab)-mix(ra,rb,h);
}
@fragment fn shipMetal(v:Vertex)->@location(0) vec4f {
 let p=v.uv;
 let t=v.info.x;
 let kick=v.info.y;
 let pulse=sin(p.y*0.36-3.*t);
 let side=vec2f(abs(p.x),p.y);
 let nose=taper(side,vec2f(0.,-23.),vec2f(0.,6.),1.5,9.2);
 let wing=taper(side,vec2f(3.,-2.),vec2f(19.,15.+pulse),8.,2.1);
 let bridge=max(0.,4.-abs(nose-wing));
 let d=min(nose,wing)-bridge*bridge/16.+0.48*pulse+0.3*sin(0.45*p.x+2.*t);
 // Rounded bevels and a moving ridge through the broad centre.
 let relief=d+1.2*sin(p.x*0.28+p.y*0.18+t*2.)+0.65*cos(p.y*0.35-t*3.);
 let slope=vec2f(dpdx(relief),dpdy(relief));
 let depth=max(-6.,d*0.63-0.75);
 var metal=0.5*(silver(p,t,slope,depth-0.47,8.,v.info.w,v.info.z*0.5)
                +silver(p,t,slope,depth+0.47,8.,v.info.w,v.info.z*0.5));
 metal=mix(metal,vec3f(0.65,0.8,0.9),0.2);
 metal+=vec3f(0.3,0.75,0.68)*(1.-smoothstep(0.,1.6,abs(d)));
 // Recessed canopy and two hot engine ports follow the local heading.
 let glass=length((p-vec2f(0.,-3.))*vec2f(1.,0.47));
 let canopy=mix(vec3f(0.02,0.11,0.17),vec3f(0.3,1.,0.89),smoothstep(-6.,4.,p.y));
 metal=mix(metal,canopy,1.-smoothstep(2.4,3.4,glass));
 let jet=vec2f(side.x-4.,(p.y-12.)/(2.4+0.35*pulse+kick));
 let thrust=exp(-dot(jet,jet)*0.19)*smoothstep(8.,13.,p.y);
 let cover=1.-smoothstep(-0.65,0.65,d);
 let light=vec3f(0.28,1.,0.87)*(thrust+0.16*exp(-0.4*abs(d)));
 return vec4f(mix(vec3f(0.28,1.,0.87),metal+light,cover),max(cover,light.g));
}
@vertex fn boltVertex(@builtin(vertex_index) i:u32,@builtin(instance_index) instance:u32)->Vertex {
 let e=effects[instance];
 let delta=e.ends.zw-e.ends.xy;
 let distance=max(1.,length(delta));
 let direction=delta/distance;
 let c=corner(i);
 var v:Vertex;
 // Extend beyond the endpoints for the muzzle flash and rounded tip.
 v.uv=vec2f((c.x+1.)*0.5*(distance+32.)-16.,c.y*26.);
 v.position=clip(e.ends.xy+direction*v.uv.x+vec2f(-direction.y,direction.x)*v.uv.y);
 v.info=e.info;
 v.extra=vec2f(distance,0.);
 if(e.info.w>1.5 || e.info.x>=e.info.y+0.09){v.position=vec4f(3.,3.,0.,1.);}
 return v;
}
fn gaussian(x:f32)->f32 {return exp(-x*x);}
@fragment fn boltLight(v:Vertex)->@location(0) vec4f {
 let age=v.info.x;
 let duration=v.info.y;
 let op=v.info.z;
 let player=v.info.w<0.5;
 let rail=player || (op>0.5 && op<1.5);
 let distance=v.extra.x;
 let front=min(1.,age/duration)*distance;
 let x=v.uv.x;
 let y=v.uv.y;
 let behind=front-x;
 let color=select(tint(op),vec3f(0.24,1.,0.84),player);
 var core=0.;
 var bloom=0.;
 if(rail){
   let burn=exp(-max(0.,age-duration)*38.);
   let beam=step(0.,x)*step(0.,behind)*burn;
   let pulse=gaussian(behind/12.)*burn;
   core=beam*gaussian(y/1.1)*(0.45+0.55*exp(-max(0.,behind)/130.))+pulse*gaussian(y/3.);
   bloom=beam*gaussian(y/5.)*0.35+pulse*gaussian(y/8.)*0.72;
 }else{
   // Sample the trajectory at each point along the wake so it bends
   // around the helix and converges with the spread at impact.
   let u=clamp(x/distance,0.,1.);
   let count=select(select(3u,4u,op>1.5),2u,op>2.5);
   for(var j=0u;j<count;j++){
     var lag=behind;
     var offset=0.;
     if(op<0.5){lag-=f32(j)*18.;}
     else if(op<2.5){offset=(f32(j)-1.5)*10.*sin(u*3.14159);}
     else{offset=(2.*f32(j)-1.)*9.*sin(u*25.)*sin(u*3.14159);}
     let dy=y-offset;
     let head=gaussian(lag/6.);
     let wake=step(0.,lag)*exp(-max(0.,lag)/14.);
     core+=(head*gaussian(dy/2.2)+0.5*wake*gaussian(dy))*step(0.,x);
     bloom+=(head+0.5*wake)*gaussian(dy/5.)*0.6*step(0.,x);
   }
 }
 let flare=exp(-age*29.);
 core+=flare*gaussian(x/2.)*gaussian(y/10.);
 bloom+=flare*exp(-dot(v.uv,v.uv)/90.);
 return vec4f(mix(color,vec3f(1.),min(0.95,core)),min(1.,core+bloom));
}
@vertex fn blastVertex(@builtin(vertex_index) i:u32,@builtin(instance_index) instance:u32)->Vertex {
 let e=effects[instance/64u];let seed=instance%64u;
 let age=select(e.info.x-e.info.y,e.info.x,e.info.w>1.5); let visible=e.info.w!=1. && age>=0. && age<1.1
   && (e.info.w>1.5 || seed<2u || (seed<42u && seed%3u!=0u));
 let op=e.info.z;let angle=f32(seed)*2.39996+op*0.8;
 let travel=(1.-exp(-max(0.,age)*3.5))*(22.+f32(seed%9u)*11.);
 var offset=vec2f(cos(angle),sin(angle))*(6.+travel);
 if(op>0.5 && op<1.5){offset.x*=1.6;offset.y*=0.3;}
 if(op>1.5 && op<2.5){offset*=0.6+0.4*abs(sin(angle*2.+age*7.));}
 if(op>2.5){let a=angle+age*6.;offset=vec2f(cos(a),sin(a))*length(offset);}
 // Carry some momentum through the target, then slow the debris.
 let delta=e.ends.zw-e.ends.xy;
 let forward=delta/max(1.,length(delta));
 offset+=forward*travel*0.46;

 var radius=2.+f32(seed%5u)*0.8; if(seed<2u){offset=vec2f(0.);radius=90.;}
 var v:Vertex;v.uv=corner(i);
 if(seed>=2u && seed%3u!=0u){
   let axis=offset/max(1.,length(offset));
   let streak=1.+3.*exp(-max(0.,age)*5.);
   v.position=clip(e.ends.zw+offset+radius*(v.uv.x*axis*streak+v.uv.y*vec2f(-axis.y,axis.x)));
 }else{v.position=clip(e.ends.zw+offset+v.uv*radius);}
 v.info=vec4f(age,op,f32(seed),select(0.,1.,visible));v.extra=vec2f(radius,0.);
 if(!visible){v.position=vec4f(3.,3.,0.,1.);}return v;
}
@fragment fn blastLight(v:Vertex)->@location(0) vec4f {
 let age=v.info.x;let d=length(v.uv);let fade=pow(max(0.,1.-age/1.1),2.);var light=0.;
 let seed=v.info.z;var color=tint(v.info.y);
 if(seed<0.5){
   let flash=exp(-d*d*45.)*exp(-age*18.)*1.8;
   let ring=gaussian((d-(0.08+0.89*(1.-exp(-age*4.))))*55.);
   light=(ring*0.65+flash+exp(-d*d*12.)*exp(-age*7.)*0.3)*fade;
   color=mix(color,vec3f(1.,0.98,0.9),clamp(flash,0.,1.));
 }else if(seed<1.5){
   let ring=gaussian((d-(0.06+0.62*(1.-exp(-age*3.))))*82.);
   let ripples=0.65+0.35*sin(atan2(v.uv.y,v.uv.x)*8.+age*12.);
   light=ring*ripples*0.45*fade;
 }else{
   if(u32(seed)%3u==0u){
     let spin=seed*0.7+age*(2.+f32(u32(seed)%5u));let c=cos(spin);let s=sin(spin);
     let p=vec2f(c*v.uv.x-s*v.uv.y,s*v.uv.x+c*v.uv.y);
     let edge=abs(p.x)*0.7+abs(p.y)*1.5;
     light=(1.-smoothstep(0.5,0.85,edge))*fade;
     color=mix(color,vec3f(0.13,0.2,0.26),0.45);
   }else{
     light=(exp(-v.uv.y*v.uv.y*28.-v.uv.x*v.uv.x*3.)+exp(-d*d*12.)*0.3)*fade;
     color=mix(color,vec3f(1.,0.96,0.85),0.45);
   }
 }
 return vec4f(color,min(1.,light)*v.info.w);
}`;
let active=null;
function dispose(r){
 if(!r || r.stopped)return;r.stopped=true;r.ready=false;
 if(r.observer)r.observer.disconnect();r.canvas.remove();if(r.device)r.device.destroy();if(active===r)active=null;
}
function create(host,overlay){
 dispose(active);const canvas=document.createElement('canvas');
 canvas.setAttribute('data-venture-gpu','');canvas.setAttribute('aria-hidden','true');
 canvas.style.cssText='position:absolute;inset:0;z-index:1;pointer-events:none;display:none';
 host.appendChild(canvas);overlay.style.position='relative';
 const r={canvas,ready:false,stopped:false,label:'Canvas'};active=r;
 r.observer=new MutationObserver(()=>{if(!canvas.isConnected || !overlay.isConnected)dispose(r);});r.observer.observe(host,{childList:true});
 (async()=>{try{
   r.api=navigator.gpu;if(!r.api)return;r.label='Starting WebGPU';r.adapter=await r.api.requestAdapter();
   if(!r.adapter || r.stopped){r.label='Canvas';return;}const device=await r.adapter.requestDevice();
   if(r.stopped){device.destroy();return;}r.device=device;device.lost.then(()=>dispose(r));device.addEventListener('uncapturederror',()=>dispose(r));
   r.context=canvas.getContext('webgpu');if(!r.context)throw Error('No GPU context');
   const format=r.api.getPreferredCanvasFormat();r.context.configure({device,format,alphaMode:'premultiplied'});
   const module=device.createShaderModule({code:shader});const info=await module.getCompilationInfo();
   if(info.messages.some(m=>m.type==='error'))throw Error('Invalid shader');
   const layout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'uniform'}},
     {binding:1,visibility:GPUShaderStage.VERTEX,buffer:{type:'read-only-storage'}}]});
   const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
   const blend={color:{srcFactor:'src-alpha',dstFactor:'one',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
   const pipeline=(vertex,fragment)=>device.createRenderPipelineAsync({layout:pipelineLayout,vertex:{module,entryPoint:vertex},fragment:{module,entryPoint:fragment,targets:[{format,blend}]},primitive:{topology:'triangle-list'}});
   [r.shield,r.ship,r.bolts,r.blasts]=await Promise.all([
     pipeline('shieldVertex','mercury'),pipeline('shipVertex','shipMetal'),
     pipeline('boltVertex','boltLight'),pipeline('blastVertex','blastLight')
   ]);
   if(r.stopped)return;
   r.settings=new Float32Array(12);r.effects=new Float32Array(256*8);
   r.uniform=device.createBuffer({size:r.settings.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
   r.storage=device.createBuffer({size:r.effects.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
   r.group=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:r.uniform}},{binding:1,resource:{buffer:r.storage}}]});r.ready=true;r.label='WebGPU';
 }catch(_){dispose(r);}})();return r;
}
function draw(r,width,height,effects,shield){
 if(!r || !r.ready || r.stopped)return false;
 try{
   if(!r.canvas.isConnected){dispose(r);return false;}if(r.canvas.width!==width || r.canvas.height!==height){r.canvas.width=width;r.canvas.height=height;}
   const count=Math.min(256,effects.length);r.settings.set([width,height]);
   // Shield data starts after the viewport in the padded Settings uniform.
   if(shield)r.settings.set(shield,2);
   for(let i=0;i<count;i++)r.effects.set(effects[i],i*8);
   const device=r.device;device.queue.writeBuffer(r.uniform,0,r.settings);if(count)device.queue.writeBuffer(r.storage,0,r.effects,0,count*8);
   const encoder=device.createCommandEncoder();const pass=encoder.beginRenderPass({colorAttachments:[{view:r.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}]});
   pass.setBindGroup(0,r.group);
   if(shield){
     pass.setPipeline(r.shield);pass.draw(6);
     pass.setPipeline(r.ship);pass.draw(6);
   }
   if(count){pass.setPipeline(r.bolts);pass.draw(6,count);pass.setPipeline(r.blasts);pass.draw(6,count*64);}
   pass.end();device.queue.submit([encoder.finish()]);r.canvas.style.display='block';return true;
 }catch(_){dispose(r);return false;}
}
// Keep the same game-time ripples on the Canvas path, with a gradient
// standing in for per-pixel reflections.
function drawShield(ctx, [hit,gain,x,y,time,opacity,ix,iy]){
 ctx.save();
 ctx.translate(x,y);
 ctx.globalAlpha=opacity;
 const silver=ctx.createLinearGradient(-18,-38,18,38);
 silver.addColorStop(0,'#819db5');
 silver.addColorStop(0.33,'#f3ffff');
 silver.addColorStop(0.42,'#26415b');
 silver.addColorStop(0.66,hit>0.25?'#ff9966':'#9bc6d6');
 silver.addColorStop(0.78,'#ffffff');
 silver.addColorStop(1,'#427687');
 ctx.beginPath();
 for(let i=0;i<96;i++){
   const a=i*Math.PI/48, dx=Math.cos(a), dy=Math.sin(a);
   const wave=Math.sin(3*a-2.3*time)+0.65*Math.sin(5*a+1.6*time);
   const ripple=hit*Math.cos(8*(dx*ix+dy*iy)-22*(1-hit));
   const radius=36+1.4*wave+3.2*ripple+2*gain;
   ctx.lineTo(dx*radius,dy*radius);
 }
 ctx.closePath();
 ctx.strokeStyle='#59fce447';ctx.lineWidth=10+2*gain;ctx.stroke();
 ctx.strokeStyle=silver;ctx.lineWidth=6+2*gain;ctx.stroke();
 ctx.strokeStyle='#f4ffff99';ctx.lineWidth=1;ctx.stroke();
 ctx.fillStyle=silver;
 const angle=0.86*time, orbit=43+4*Math.sin(time*2.2);
 ctx.beginPath();ctx.arc(Math.cos(angle)*orbit,Math.sin(angle)*orbit,3.8,0,2*Math.PI);ctx.fill();
 ctx.restore();
}
// Silver swept wings for Canvas and for frames where the ship needs
// to sit beneath an approaching equation on the Quil layer.
function drawShip(ctx, x, y, angle, kick, time) {
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(angle);
 ctx.translate(0,kick*4);
 const pulse=Math.sin(time*3);
 const silver=ctx.createLinearGradient(-13,-8,13,4+pulse*3);
 silver.addColorStop(0,'#4a7287');
 silver.addColorStop(0.23,'#efffff');
 silver.addColorStop(0.42,'#406075');
 silver.addColorStop(0.61,'#ffffff');
 silver.addColorStop(0.76,'#426579');
 silver.addColorStop(1,'#b9f9f4');
 for (const sign of [-1,1]) {
   ctx.fillStyle='#73ffdfaa';
   ctx.beginPath();ctx.moveTo(sign,9);ctx.lineTo(7*sign,10);
   ctx.lineTo(4*sign,23+pulse*2+kick*3);ctx.fill();
 }
 ctx.fillStyle=silver;ctx.strokeStyle='#94ffea';ctx.lineWidth=1;
 ctx.beginPath();ctx.moveTo(0,-24);
 ctx.bezierCurveTo(4,-22,4,-9,10,-3);
 ctx.quadraticCurveTo(30,24+pulse,12,14);
 ctx.quadraticCurveTo(0,10,-12,14);
 ctx.quadraticCurveTo(-30,24+pulse,-10,-3);
 ctx.bezierCurveTo(-4,-9,-4,-22,0,-24);
 ctx.fill();ctx.stroke();
 ctx.fillStyle='#0a4753';ctx.beginPath();ctx.ellipse(0,-3,3,6,0,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.restore();
}
function status(r){return r && !r.stopped?r.label:'Canvas';}
module.exports={create,draw,drawShield,drawShip,status,dispose};
