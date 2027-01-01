// Transparent combat layer. Quil composites the other mercury shapes and text.
const silver=require('./venture_silver.js');
const {cells}=require('./venture_fluid.js');
const armour=require('./venture_armour.js');
// Three samples per game pixel along each axis, only over the ship
// and ring. This also keeps the metal legible on high-density displays.
const patch=112, samples=3;
const shader=`
struct Settings { viewport: vec2f, hit: f32, gain: f32, shield: vec4f, impact: vec2f, motion: vec2f, rim:array<vec4f,${cells/4}> }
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
 let u=a*${cells}./6.2831853+${cells}.;
 let i=u32(u)%${cells}u;
 let j=(i+1u)%${cells}u;
 let surface=mix(settings.rim[i/4u][i%4u],settings.rim[j/4u][j%4u],fract(u));
 let radius=36.+0.9*wave+3.2*ripple+2.*gain+4.*tanh(surface/4.);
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
 let slope=vec2f(dpdx(d),dpdy(d))*${samples}.;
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
// Smooth joins give the wings, engine housings and keel one liquid skin.
fn joinHull(a:f32,b:f32,k:f32)->f32 {
 let bridge=max(0.,k-abs(a-b));
 return min(a,b)-bridge*bridge/(4.*k);
}
fn inside(d:f32)->f32 {return 1.-smoothstep(-0.35,0.35,d);}
@fragment fn shipMetal(v:Vertex)->@location(0) vec4f {
 let p=v.uv;
 let t=v.info.x;
 let kick=v.info.y;
 let side=vec2f(abs(p.x),p.y);
 let flow=sin(0.37*p.y-3.2*t);
 let flex=0.45*flow+1.6*kick;
 // A long prow, concave trailing edges and two separate engine pods.
 let keel=taper(side,vec2f(0.,-23.4),vec2f(0.,-1.),1.,6.8);
 let aft=taper(side,vec2f(0.,-2.),vec2f(0.,9.),6.4,1.8);
 let fuselage=joinHull(keel,aft,1.3);
 let wingPoint=vec2f(22.-kick,13.+flex);
 let wingPos=side-vec2f(0.,0.028*(side.x-10.)*(side.x-22.));
 let wing=taper(wingPos,vec2f(3.,-8.),wingPoint,6.1,1.15);
 let pod=taper(side,vec2f(6.7,-6.),vec2f(8.,12.),1.5,3.4);
 let body=joinHull(fuselage,wing,3.);
 let d=joinHull(body,pod,2.6)+0.16*flow;
 let edge=inside(d);
 let mint=vec3f(0.23,1.,0.84);
 let ink=vec3f(0.012,0.046,0.09);
 // Round each volume separately. Screen-space derivatives keep the
 // environment stationary as the fighter turns beneath it.
 let ridge=clamp(1.-abs(fuselage+6.)/7.,0.,1.);
 let height=0.87*d+0.55*joinHull(0.,pod,2.)+0.84*joinHull(0.,fuselage,2.)
             +0.38*sin(0.56*p.x+0.29*p.y-2.6*t)-ridge*0.45*flow;
 let slope=vec2f(dpdx(height),dpdy(height))*${samples}.*0.63;
 let depth=max(-4.9,d*0.5-0.56);
 var metal=silver(p,t,slope,depth,6.,v.info.w,v.info.z*0.6);
 metal=metal*vec3f(0.80,0.87,0.93)+vec3f(0.04,0.055,0.065);
 let gap=min(abs(pod),abs(fuselage));
 let seam=(1.-smoothstep(0.12,0.92,gap))*smoothstep(0.4,2.,-d);
 metal=mix(metal,ink,0.66*seam);
 let vane=taper(wingPos,vec2f(10.4,0.2),wingPoint-vec2f(2.1,2.3),1.36,0.23);
 metal=mix(metal,ink,0.88*inside(vane));
 metal+=mint*inside(vane+0.73)*(0.7+0.24*flow+kick);
 let keelLight=taper(side,vec2f(0.,4.2),vec2f(0.,8.6),1.6,0.16);
 metal=mix(metal,ink,inside(keelLight-0.65));
 metal+=mint*inside(keelLight)*(0.82+0.15*flow+kick);
 let lip=(1.-smoothstep(0.1,1.05,abs(d)));
 metal=mix(metal,vec3f(0.69,1.,0.96),lip);
 // Teardrop glass with a dark socket and a curved specular streak.
 let glass=taper(side,vec2f(0.,-12.),vec2f(0.,-1.2),0.8,3.38);
 let g=vec2f(p.x/max(0.8,3.6+0.18*p.y),(p.y+4.5)/8.);
 let caustic=exp(-3.5*abs(g.y-0.57+0.42*g.x*g.x+0.07*flow));
 let glint=exp(-70.*pow(abs(g.x+0.54-0.19*g.y*g.y),2.)-3.*pow(abs(g.y+0.38),2.));
 let canopy=ink+vec3f(0.,0.48,0.61)*(0.42+0.63*g.y+caustic)
                 +vec3f(0.96,1.24,1.28)*glint;
 metal=mix(metal,ink,inside(glass-0.92));
 metal=mix(metal,canopy,inside(glass));
 metal+=mint*inside(glass)*exp(-3.2*abs(glass))*(0.76+kick);
 // Flicker the jets independently and extend both plumes during recoil.
 let jet=side-vec2f(8.,13.3);
 let port=taper(jet,vec2f(-1.85,0.),vec2f(1.85,0.),0.76,0.76);
 metal=mix(metal,ink,inside(port-0.7));
 metal+=vec3f(0.68,1.,0.99)*inside(port);
 let flicker=sin(16.*t+0.46*p.x)+0.45*sin(23.*t);
 let speed=10.+1.15*flicker+4.*kick;
 let u=clamp(jet.y/speed,0.,1.);
 let plume=smoothstep(-1.,1.,jet.y)*(1.-smoothstep(0.45,1.,u))
           *exp(-jet.x*jet.x/(0.28+5.2*(1.-u)*(1.-u)));
 let light=vec3f(0.08,0.89,0.94);
 let fire=mix(light,vec3f(0.92,1.,1.),plume);
 let glow=0.5*exp(-0.065*dot(jet,jet))+0.14*exp(-0.55*abs(d));
 let muzzle=kick*exp(-0.083*dot(p+vec2f(0.,23.),p+vec2f(0.,23.)));
 return vec4f(mix(mix(light,fire,plume),metal,edge)+mint*muzzle,
              max(edge,max(muzzle,plume+glow*(1.-plume))));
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
 canvas.width=canvas.height=patch*samples;
 canvas.style.cssText=`position:absolute;top:0;left:0;width:${patch}px;height:${patch}px;z-index:1;pointer-events:none;display:none`;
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
   const layout=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}}]});
   const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
   const blend={color:{srcFactor:'src-alpha',dstFactor:'one',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}};
   const pipeline=(vertex,fragment)=>device.createRenderPipelineAsync({layout:pipelineLayout,vertex:{module,entryPoint:vertex},fragment:{module,entryPoint:fragment,targets:[{format,blend}]},primitive:{topology:'triangle-list'}});
   [r.shield,r.ship]=await Promise.all([
     pipeline('shieldVertex','mercury'),pipeline('shipVertex','shipMetal')
   ]);
   if(r.stopped)return;
   r.settings=new Float32Array(12+cells);
   r.uniform=device.createBuffer({size:r.settings.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
   r.group=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:r.uniform}}]});r.ready=true;r.label='WebGPU';
 }catch(_){dispose(r);}})();return r;
}
function draw(r,shield,wave){
 if(!r || !r.ready || r.stopped)return false;
 try{
   if(!r.canvas.isConnected){dispose(r);return false;}
   r.settings.set([patch,patch]);
   // Shield data starts after the viewport in the padded Settings uniform.
   if(shield){
     const x=shield[2]-patch/2, y=shield[3]-patch/2;
     if(x!==r.x || y!==r.y){
       r.canvas.style.transform=`translate(${x}px,${y}px)`;
       r.x=x;r.y=y;
     }
     r.settings.set(shield,2);
     if(wave)r.settings.set(wave,12);else r.settings.fill(0,12);
     r.settings[4]=r.settings[5]=patch/2;
   }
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
function drawShield(ctx, [hit,gain,x,y,time,level,ix,iy],surface){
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
 for(let i=0;i<cells;i++){
   const a=i*2*Math.PI/cells, dx=Math.cos(a), dy=Math.sin(a);
   const wave=Math.sin(3*a-2.3*time)+0.65*Math.sin(5*a+1.6*time);
   const ripple=hit*Math.cos(8*(dx*ix+dy*iy)-22*(1-hit));
   const radius=36+0.9*wave+3.2*ripple+2*gain+4*Math.tanh((surface?.[i]||0)/4);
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
// The player also passes behind equations on the 2D layer. Keep the
// same wing sweep, glass, nozzle spacing and firing motion in that pass.
function drawShip(ctx, x, y, angle, kick, time) {
 ctx.save();
 ctx.translate(x,y);
 ctx.rotate(angle);
 ctx.translate(0,kick*4);
 const flow=Math.sin(4.81-3.2*time);
 const tip=22-kick, sweep=13+0.45*flow+1.6*kick;
 const ink='#06182b', mint='#56ffe3';
 function lacquer(x0,y0,x1,y1,colours) {
   const g=ctx.createLinearGradient(x0,y0,x1,y1);
   colours.forEach((c,i)=>g.addColorStop(i/(colours.length-1),c));
   return g;
 }
 function plate(fill,stroke,width) {
   ctx.fillStyle=fill;ctx.fill();
   if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
 }
 const silver=['#335c76','#efffff','#8bc9d7','#18334b','#bbebf6','#ffffff','#448097'];
 const wave=Math.sin(time*2.6);
 ctx.lineJoin='round';
 for(const sign of [-1,1]){
   ctx.save();ctx.scale(sign,1);
   const flicker=Math.sin(time*16+sign*3.68)+0.45*Math.sin(time*23);
   const length=10+1.15*flicker+4*kick;
   const jet=ctx.createRadialGradient(8,14,0,8,14,6);
   jet.addColorStop(0,'#50fffebe');jet.addColorStop(1,'#1fe4dc00');
   ctx.fillStyle=jet;ctx.fillRect(2,8,12,12);
   ctx.beginPath();ctx.moveTo(5.6,14);ctx.lineTo(8,13.3+length);ctx.lineTo(10.4,14);
   plate(lacquer(8,14,8,13.3+length,['#fff','#66fffa','#00d8ea00']));
   ctx.beginPath();ctx.moveTo(2,-12);
   ctx.bezierCurveTo(8,-13,tip-4,sweep-10,tip+0.9,sweep);
   ctx.quadraticCurveTo(tip+1,sweep+2,tip-1,sweep+0.4);
   ctx.quadraticCurveTo(11,4,2,8);ctx.closePath();
   plate(lacquer(14,-5,6,7+wave,silver),'#abfffa',0.8);
   ctx.beginPath();ctx.moveTo(10,-1.4);
   ctx.quadraticCurveTo(15,3,tip-2,sweep-2);
   ctx.quadraticCurveTo(14,5,9.5,2);ctx.closePath();
   plate(ink);
   ctx.fillStyle=mint;ctx.beginPath();ctx.ellipse(12,2,2.6,0.5,0.8,0,2*Math.PI);ctx.fill();
   ctx.beginPath();ctx.moveTo(6.5,-8);
   ctx.bezierCurveTo(9,-8,11.3,8,11,13.5);
   ctx.quadraticCurveTo(8,16.5,5,13.5);
   ctx.quadraticCurveTo(3,0,6.5,-8);
   plate(lacquer(4,2,12,wave,silver),ink,0.7);
   ctx.beginPath();ctx.roundRect(5.2,12.3,5.6,2,1);
   plate(mint,ink,0.8);
   ctx.restore();
 }
 ctx.beginPath();ctx.moveTo(0,-24);
 ctx.bezierCurveTo(2,-24,7,-6,7,-1);
 ctx.quadraticCurveTo(6,6,0,11);
 ctx.quadraticCurveTo(-6,6,-7,-1);
 ctx.bezierCurveTo(-7,-6,-2,-24,0,-24);
 plate(lacquer(-7,-3,7+wave,2,silver),'#adffef',0.75);
 ctx.beginPath();ctx.moveTo(0,-13);
 ctx.bezierCurveTo(2,-13,3.8,-3,3.8,-1);
 ctx.bezierCurveTo(3.8,3.6,-3.8,3.6,-3.8,-1);
 ctx.bezierCurveTo(-3.8,-3,-2,-13,0,-13);
 plate(lacquer(0,-12,0,2,['#001122','#054365','#06bacc','#70fffc']),ink,1.6);
 ctx.fillStyle='#dfffff';ctx.beginPath();ctx.ellipse(-1.25,-6,0.45,2.7,0.18,0,2*Math.PI);ctx.fill();
 ctx.beginPath();ctx.moveTo(0,9);ctx.lineTo(-1.8,4);
 ctx.quadraticCurveTo(0,2.6,1.8,4);ctx.closePath();plate(mint,ink,1);
 if(kick>0) {
   const flash=ctx.createRadialGradient(0,-23,0,0,-23,6);
   flash.addColorStop(0,'#c8fffa');flash.addColorStop(1,'#39ffe500');
   ctx.globalAlpha=kick;ctx.fillStyle=flash;ctx.fillRect(-6,-29,12,12);
 }
 ctx.restore();
}
function status(r){return r && !r.stopped?r.label:'Canvas';}
module.exports={create,draw,drawShield,drawShip,status,dispose};
