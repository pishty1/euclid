// Shared WGSL surface model for the ship, shield, enemies and droplets.
module.exports=`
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
fn taper(p:vec2f,a:vec2f,b:vec2f,ra:f32,rb:f32)->f32 {
 let ab=b-a;
 let h=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
 return length(p-a-h*ab)-mix(ra,rb,h);
}
`;
