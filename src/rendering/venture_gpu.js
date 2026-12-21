// Transparent combat layer. Quil composites the other mercury shapes and text.
const silver=require('./venture_silver.js');
const armour=require('./venture_armour.js');
const shader=`
struct Settings { viewport: vec2f, hit: f32, gain: f32, shield: vec4f, impact: vec2f, motion: vec2f }
@group(0) @binding(0) var<uniform> settings: Settings;
struct Vertex { @builtin(position) position: vec4f, @location(0) uv: vec2f,
 @location(1) info: vec4f, @location(2) extra: vec2f }
fn clip(p:vec2f)->vec4f { return vec4f(p/settings.viewport.xy*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.); }
fn corner(i:u32)->vec2f {
 var c=array<vec2f,6>(vec2f(-1.,-1.),vec2f(1.,-1.),vec2f(-1.,1.),vec2f(-1.,1.),vec2f(1.,-1.),vec2f(1.,1.)); return c[i];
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
${silver}
@fragment fn mercury(v:Vertex)->@location(0) vec4f {
 let p=v.uv;
 let r=max(length(p),0.01);
 let a=atan2(p.y,p.x);
 let t=v.info.x;
 let hit=v.info.z;
 let gain=v.info.w;
 let nova=v.info.y>1.5;
 let wave=sin(3.*a-2.3*t)+0.65*sin(5.*a+1.6*t);
 let ripple=hit*cos(8.*dot(p/r,v.extra)-22.*(1.-hit));
 let radius=36.+1.4*wave+3.2*ripple+2.*gain;
 let width=3.5+1.25*sin(2.*a+t)+0.65*wave+gain;
 var d=abs(r-radius)-width;
 // Left and right match the controls. Two beads for Arc, three for Nova.
 let drift=0.085*sin(t*1.8);
 d=bead(d,p,2.93+drift,44.+1.8*sin(t*2.2),3.5);
 d=bead(d,p,3.35+drift,44.+1.8*cos(t*2.2),3.5);
 if(nova){
   d=bead(d,p,-0.38-drift,44.+1.7*cos(t*2.2),3.1);
   d=bead(d,p,-drift,45.-1.7*sin(t*2.2),3.7);
   d=bead(d,p,0.38-drift,44.-1.7*cos(t*2.2),3.1);
 }
 // Derivatives follow both the waves and the liquid joins.
 let slope=vec2f(dpdx(d),dpdy(d));
 // Average across the tube to soften subpixel reflection bands.
 let metal=(silver(p,t,slope,d-0.32,width,gain,hit)
           +silver(p,t,slope,d,width,gain,hit)
           +silver(p,t,slope,d+0.32,width,gain,hit))/3.;
 let cover=1.-smoothstep(-0.65,0.65,d);
 let glow=0.36*exp(-0.27*abs(d));
 let right=select(0.,smoothstep(-4.,4.,p.x),nova);
 let signal=mix(vec3f(0.17,0.59,1.),vec3f(0.82,0.28,1.),right);
 let silverLight=dot(metal,vec3f(0.22,0.58,0.2));
 let liquid=signal*(0.39+0.56*silverLight)+0.64*max(0.,silverLight-0.64);
 return vec4f(mix(signal,liquid,cover),max(cover,glow));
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
`;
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
   // Optional: the gradient finish remains available during compilation.
   armour.bake(device,format,r).then(sheet=>{if(!r.stopped)r.armour=sheet;})
     .catch(()=>{r.armour=null;});
   const module=device.createShaderModule({code:shader});const info=await module.getCompilationInfo();
   if(info.messages.some(m=>m.type==='error'))throw Error('Invalid shader');
   const layout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'uniform'}}]});
   const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
   const blend={color:{srcFactor:'src-alpha',dstFactor:'one',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
   const pipeline=(vertex,fragment)=>device.createRenderPipelineAsync({layout:pipelineLayout,vertex:{module,entryPoint:vertex},fragment:{module,entryPoint:fragment,targets:[{format,blend}]},primitive:{topology:'triangle-list'}});
   [r.shield,r.ship]=await Promise.all([
     pipeline('shieldVertex','mercury'),pipeline('shipVertex','shipMetal')
   ]);
   if(r.stopped)return;
   r.settings=new Float32Array(12);
   r.uniform=device.createBuffer({size:r.settings.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
   r.group=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:r.uniform}}]});r.ready=true;r.label='WebGPU';
 }catch(_){dispose(r);}})();return r;
}
function draw(r,width,height,shield){
 if(!r || !r.ready || r.stopped)return false;
 try{
   if(!r.canvas.isConnected){dispose(r);return false;}if(r.canvas.width!==width || r.canvas.height!==height){r.canvas.width=width;r.canvas.height=height;}
   r.settings.set([width,height]);
   // Shield data starts after the viewport in the padded Settings uniform.
   if(shield)r.settings.set(shield,2);
   const device=r.device;device.queue.writeBuffer(r.uniform,0,r.settings);
   const encoder=device.createCommandEncoder();const pass=encoder.beginRenderPass({colorAttachments:[{view:r.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}]});
   pass.setBindGroup(0,r.group);
   if(shield){
     if(shield[5]>0){pass.setPipeline(r.shield);pass.draw(6);}
     pass.setPipeline(r.ship);pass.draw(6);
   }
   pass.end();device.queue.submit([encoder.finish()]);r.canvas.style.display='block';return true;
 }catch(_){dispose(r);return false;}
}
// Keep the same game-time ripples on the Canvas path, with a gradient
// standing in for per-pixel reflections.
function drawShield(ctx, [hit,gain,x,y,time,level,ix,iy]){
 if(!level)return;
 ctx.save();
 ctx.translate(x,y);
 const nova=level===2;
 const signal=ctx.createLinearGradient(-4,0,4,0);
 signal.addColorStop(0,'#399dff');
 signal.addColorStop(1,nova?'#d359ff':'#399dff');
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
 ctx.strokeStyle=signal;ctx.globalAlpha=0.24;ctx.lineWidth=11+2*gain;ctx.stroke();
 ctx.globalAlpha=1;ctx.lineWidth=7+2*gain;ctx.stroke();
 ctx.globalAlpha=0.6;ctx.strokeStyle=silver;ctx.lineWidth=4+2*gain;ctx.stroke();
 ctx.globalAlpha=1;
 ctx.strokeStyle='#f4ffff99';ctx.lineWidth=1;ctx.stroke();
 const drift=0.085*Math.sin(time*1.8), phase=time*2.2;
 function bead(angle,orbit,radius){
   ctx.fillStyle=signal;
   const px=Math.cos(angle)*orbit, py=Math.sin(angle)*orbit;
   ctx.beginPath();ctx.arc(px,py,radius,0,2*Math.PI);ctx.fill();
   ctx.fillStyle='#edfcff';ctx.beginPath();ctx.arc(px-0.6,py-0.7,radius*0.51,0,2*Math.PI);ctx.fill();
 }
 bead(2.93+drift,44+1.8*Math.sin(phase),3.5);
 bead(3.35+drift,44+1.8*Math.cos(phase),3.5);
 if(nova){
   bead(-0.38-drift,44+1.7*Math.cos(phase),3.1);
   bead(-drift,45-1.7*Math.sin(phase),3.7);
   bead(0.38-drift,44-1.7*Math.cos(phase),3.1);
 }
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
