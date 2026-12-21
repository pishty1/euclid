// Pre-shade the six metals once. Pan each plate's reflection with game
// time, so the same pixels can also be sampled by the fracture simulation.
const shader = `
@vertex fn metalVertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return vec4f(p*2.-1.,0.,1.);
}
@fragment fn metalLight(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let metals=array<vec3f,6>(
    vec3f(1.,0.61,0.17), vec3f(1.,0.28,0.37), vec3f(0.61,0.4,1.),
    vec3f(0.17,0.64,1.), vec3f(1.,0.8,0.3), vec3f(1.,0.27,0.77));
  let tint=metals[u32(pixel.y)/96u];
  let uv=vec2f(pixel.x/256.,fract(pixel.y/96.))*2.-1.;
  // Rolled alloy reflecting the deck, horizon and overhead strip lights.
  let grain=fract(sin(floor(pixel.y)*78.233+floor(pixel.x/12.)*12.9898)*43758.5453);
  let n=normalize(vec3f(0.76*uv.x,uv.y+0.21*uv.x+0.03*(grain-0.5),1.));
  let ray=reflect(vec3f(0.,0.,-1.),n);
  let h=ray.y+0.14*ray.x;
  let sky=mix(vec3f(0.24,0.36,0.52),vec3f(1.),smoothstep(-1.,-0.25,h));
  let deck=mix(vec3f(0.045,0.07,0.14),vec3f(0.92,0.95,1.),smoothstep(0.02,0.95,h));
  let env=mix(sky,deck,smoothstep(-0.24,-0.07,h));
  let band=abs(ray.x+0.43*ray.z-0.18*ray.y);
  let strip=1.-smoothstep(0.03,0.18,band);
  let glint=1.-smoothstep(0.015,0.09,abs(h-0.58));
  let alloy=mix(tint,vec3f(1.),0.15+0.18*abs(ray.x));
  let light=env*alloy+mix(tint,vec3f(1.),0.7)*(0.75*strip+0.57*glint);
  return vec4f(light+0.045*(grain-0.5),1.);
}`;

async function bake(device,format) {
  const module=device.createShaderModule({code:shader});
  const pipeline=await device.createRenderPipelineAsync({
    layout:'auto',vertex:{module,entryPoint:'metalVertex'},
    fragment:{module,entryPoint:'metalLight',targets:[{format}]}
  });
  const target=document.createElement('canvas');
  target.width=256; target.height=6*96;
  const context=target.getContext('webgpu');
  context.configure({device,format});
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

function polygon(points) {
  const path=new Path2D();
  for (const [x,y] of points) path.lineTo(x,y);
  path.closePath();
  return path;
}

function frame(r,h,cut) {
  return polygon([[-r+cut,-h],[r-cut,-h],[r,-h+cut],[r,h-cut],
                  [r-cut,h],[-r+cut,h],[-r,h-cut],[-r,-h+cut]]);
}

function coat(ctx, sheet, kind, phase, path, r, h, colour) {
  const offset=Math.sin(phase), roll=Math.cos(phase*0.87);
  ctx.save();
  ctx.lineJoin='round';
  ctx.strokeStyle='#030b17'; ctx.lineWidth=2.8; ctx.stroke(path);
  ctx.clip(path);
  if (sheet) {
    ctx.drawImage(sheet,42+offset*40,kind*96+12+roll*10,172,72,-r,-h,2*r,2*h);
  } else {
    const g=ctx.createLinearGradient(-0.13*r,-h,0.13*r,h);
    const seam=0.46+0.1*roll;
    g.addColorStop(0,'#273850'); g.addColorStop(0.22,colour);
    g.addColorStop(seam-0.06,'#f2f7ff'); g.addColorStop(seam,'#101828');
    g.addColorStop(0.82,colour); g.addColorStop(1,'#34465f');
    ctx.fillStyle=g; ctx.fillRect(-r,-h,2*r,2*h);
    const x=offset*r*0.8;
    const shine=ctx.createLinearGradient(x-r*0.23,0,x+r*0.23,0);
    shine.addColorStop(0,'#ffffff00'); shine.addColorStop(0.5,'#ffffffa0'); shine.addColorStop(1,'#ffffff00');
    ctx.fillStyle=shine; ctx.fillRect(-r,-h,2*r,2*h);
  }
  const bevel=ctx.createLinearGradient(-r*0.24,-h,r*0.24,h);
  bevel.addColorStop(0,'#ffffffdb'); bevel.addColorStop(0.4,colour);
  bevel.addColorStop(0.7,'#16263bbb'); bevel.addColorStop(1,'#a6b8c8bb');
  ctx.lineWidth=2; ctx.strokeStyle=bevel; ctx.stroke(path);
  ctx.restore();
}

function lamp(ctx,x,y,r,colour) {
  ctx.fillStyle='#0b1725'; ctx.beginPath(); ctx.arc(x,y,r+1.2,0,2*Math.PI); ctx.fill();
  ctx.fillStyle=colour; ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
  ctx.fillStyle='#ffffff'; ctx.beginPath(); ctx.arc(x,y-0.3,r*0.46,0,2*Math.PI); ctx.fill();
}

const hulls = {
  add:polygon([[-9,-24],[9,-24],[12,-11],[25,-8],[29,0],[25,8],[12,11],
               [9,24],[-9,24],[-12,11],[-25,8],[-29,0],[-25,-8],[-12,-11]]),
  subtract:polygon([[-31,-5],[-20,-20],[-6,-10],[0,-13],[6,-10],[20,-20],[31,-5],
                    [24,12],[8,14],[6,24],[-6,24],[-8,14],[-24,12]]),
  fin:polygon([[3,4],[20,8],[28,24],[13,21]]),
  rail:frame(29,9,6),
  pod:frame(12,7,4)
};

// Work in local ship coordinates. Both the main canvas and the impact
// buffer use these silhouettes. The equation is drawn afterwards by Quil.
function drawHull(ctx,renderer,kind,colour,width,time,id) {
  const sheet=renderer?.armour;
  const phase=1.65*time+id*2.4+kind;
  const r=width/2;
  ctx.save();
  ctx.rotate(0.045*Math.sin(time*1.8+id));
  ctx.scale(Math.max(1.5,Math.min(2.5,width/48)),1);
  const plate=(path,w,h,angle=phase)=>coat(ctx,sheet,kind,angle,path,w,h,colour);
  if (kind===0) {
    plate(hulls.add,29,24);
    for (const sign of [-1,1]) {
      lamp(ctx,0,sign*20,1.9,colour);
      lamp(ctx,sign*26,0,1.6,colour);
    }
  } else if (kind===1) {
    plate(hulls.subtract,31,24);
    for (const sign of [-1,1]) {
      lamp(ctx,sign*26,-5,1.8,colour);
      ctx.fillStyle='#142233';ctx.fillRect(sign*2-0.8,16,1.6,7);
    }
  } else if (kind===2) {
    for (const sx of [-1,1]) for (const sy of [-1,1]) {
      ctx.save();ctx.scale(sx,sy);
      plate(hulls.fin,28,24,phase+sx+sy*0.7);
      lamp(ctx,22,18,1.45,colour);
      ctx.restore();
    }
  } else {
    plate(hulls.rail,29,9);
    for (const sign of [-1,1]) {
      ctx.save();ctx.translate(0,sign*(17+1.5*Math.sin(time*2+id)));
      plate(hulls.pod,12,7,phase+sign);
      lamp(ctx,0,sign*2.5,1.6,colour);
      ctx.restore();
      lamp(ctx,sign*26,0,1.5,colour);
    }
  }
  ctx.restore();

  // Chamfered armoured rim around a recessed, matte readout.
  ctx.save();
  coat(ctx,sheet,kind,phase+0.55,frame(r,17,8),r,17,colour);
  const glass=frame(r-4,13,6);
  ctx.fillStyle='#06131d'; ctx.fill(glass);
  ctx.strokeStyle='#030b13'; ctx.lineWidth=1.5; ctx.stroke(glass);
  ctx.fillStyle=colour;
  for (const sign of [-1,1]) ctx.fillRect(sign*(r-2)-1,-3,2,6);
  ctx.restore();
}

function drawBeacon(ctx,renderer,echo,colour,width,time,id) {
  const r=width/2;
  const shape=inset=>{
    if (echo) return polygon([[0,-30+inset*1.45],[r-inset*2.3,22-inset],[-r+inset*2.3,22-inset]]);
    const path=new Path2D();
    path.ellipse(0,0,r-inset,23-inset,0,0,Math.PI*2);
    return path;
  };
  ctx.save();
  coat(ctx,renderer?.armour,echo?5:4,time*1.65+id,shape(0),r,30,colour);
  ctx.fillStyle=echo?'#110d1d':'#05191d';
  ctx.fill(shape(4));
  ctx.restore();
}

module.exports={bake,drawHull,drawBeacon};
