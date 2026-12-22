import {add,sub,scale,unit,blend,cross,TAU,sin,cos,hypot,noise,max,min,floor,clamp} from './flight.js'
export {artEffects,impactEffects,drawDebris}
const mint=[.2,1,.74],fire=[1,.55,.104],whiteHot=[1,.94,.63]
function artEffects(lines,art,light){
 const {t,hit,power,sword}=art
 if(power<.012)return
 const u=clamp((t-.24)/1.28),v=clamp((t-hit-1.32)/1.29)
 const f=u*u*(3-2*u)*(1-v*v*(3-2*v))
 const s={...sword,len:sword.len*f,tip:add(sword.p,sword.d,sword.len*.867*f)}
 if(f<.24)return
 const normal=cross(s.d,s.edge),seed=floor(t*14)
 const edge=(shot,u,side)=>add(add(shot.p,shot.d,shot.len*u),shot.edge,side*shot.len*.036*min(1,(.867-u)/.16))
 const flare=1+.43*sin(t*7)
 for(const sign of [-1,1]){
  for(let j=0;j<23;j++){
   const a=edge(s,j*.03768,sign),b=edge(s,(j+1)*.03768,sign)
   lines.line(a,b,.64,mint,power*1.7)
   lines.line(a,b,3.6,mint,power*.18*flare)
  }
 }
 const surge=clamp((t-hit+1.13)*1.9)*clamp((hit+.76-t)*1.75)
 // Time-sampled blade edges form a curved sheet behind the cutting edge.
 if(surge){
  const path=art.history
  for(let j=1;j<path.length;j++){
   const prev=path[j-1],next=path[j],alpha=(j/path.length)**1.4*surge
   for(let k=0;k<62;k++){
    const u=.14+.72*k/62
    const a=edge(prev,u,-1),b=edge(next,u,-1)
    lines.line(a,b,k%9===0?.72:2.8,k%11?mint:fire,alpha*(k%9===0?.8:.069))
   }
  }
 }
 for(let i=0;i<6;i++){
  let prev
  for(let j=0;j<=50;j++){
   const u=j/50,a=u*TAU*1.6+t*3.68+TAU*i/6
   const r=(5.4+5*sin(u*3.14))*(1-u*.62)
   const p=add(add(add(s.p,s.d,s.len*(u*.893-.034)),s.edge,r*cos(a)),normal,r*sin(a))
   if(j)lines.line(prev,p,.22,i%3?mint:fire,power*(.5+sin(t*6+i+u*5)*.4))
   prev=p
  }
 }
 if(light){
  const amount=power*light*(.34+.24*surge)
  for(let k=0;k<8;k++){
   const a=TAU*noise(seed+76*k),b=noise(k*73+floor(t*5))
   const pos=add(s.p,s.d,s.len*(b*.78-.02))
   const arm=add(add(pos,s.edge,cos(a)*10),normal,sin(a)*10)
   lines.lightning(arm,add(pos,s.d,s.len*.19),k*9+seed*67,amount,1.47)
  }
  if(surge>.02){
   for(let j=0;j<3;j++){
    const p=add(s.tip,[-41+noise(seed+j)*82,60+j*26,10-j*26])
    lines.lightning(s.tip,p,j*19+seed,amount*surge,2.34)
   }
  }
 }
}
function impactEffects(lines,blast,now,light){
 const age=now-blast.at,c=blast.point,k=blast.style
 const glow=Math.exp(-age*.87)
 if(age<1.25){
  for(let n=0;n<4;n++){
   const a=age-n*.054
   if(a<0)continue
   const r=112*(1-Math.exp(-a*2.58))
   const pt=j=>add(c,[cos(j)*r,2+4*a+sin(j*7)*.4,sin(j)*r])
   for(let j=0;j<144;j++)lines.line(pt(j*TAU/144),pt((j+1)*TAU/144),.73+.3*n,n?mint:whiteHot,max(0,1.12-a)*.87)
  }
 }
 // Branching incandescent fractures and ballistic embers along the scar.
 for(let n=0;n<14;n++){
  let p=blast.samples[(n*13)%41]
  const az=TAU*noise(n*227+k)
  for(let j=0;j<6;j++){
   const a=az+1.6*(noise(n*13+j)-.5),r=2.6+noise(n+j)*4
   const q=add(p,[cos(a)*r,.12*sin(a),sin(a)*r])
   lines.line(p,q,.36,fire,glow*1.8)
   lines.line(p,q,1.6,fire,glow*.37)
   p=q
  }
 }
 for(let i=0;i<550;i++){
  const t=age-noise(i+132)*.45
  if(t<0||t>1.63)continue
  const a=noise(i)*TAU,r=5+noise(i+38)*36,h=9+noise(i+51)*43
  const origin=blast.samples[i%41]
  const pt=u=>add(origin,[cos(a)*r*u,h*u-27*u*u,sin(a)*r*u])
  if(pt(t)[1]>origin[1])lines.line(pt(t),pt(max(0,t-.052)),.16,i%4?fire:mint,1.75-t,.031)
 }
 if(light&&age<.74){
  for(let i=0;i<4;i++){
   const seed=49*i+floor(age*10)
   const start=add(c,[(noise(seed)-.5)*128,117+noise(seed+1)*45,(noise(seed+60)-.5)*72])
   lines.lightning(start,blast.samples[4+i*11],seed*53,light*glow,i===1?3.7:1.68)
  }
 }
}

// A single draw call for ballistic stone fragments and a second for dust.
function drawDebris(g,header,pipeline){
 const vertex=header+`
 uniform vec4 samples[41];
 uniform int dustMode;
 out vec3 tint;
 out vec2 st;
 out float alpha,rangeV;
 float rand(float x){return fract(sin(x*42.31)*54893.04);}
 const vec3 tetra[4]=vec3[4](vec3(-1,-.76,.62),vec3(1,-.65,.5),vec3(.22,1,.22),vec3(.44,-.56,-1.));
 const int faces[12]=int[12](0,1,2,1,3,2,2,3,0,3,1,0);
 void main(){
  bool dust=dustMode==1;
  int count=dust?6:12;
  int id=gl_VertexID/count,k=gl_VertexID%count;
  float seed=float(id)+1.;
  float age=time-rand(seed+32.)*.45;
  float a=rand(seed)*6.28318;
  vec3 p=samples[id%41].xyz;
  float speed=rand(seed+531.);
  float t=max(0.,age);
  float size=.22+1.51*pow(rand(seed+12.),3.);
  float r=t*(dust?3.+speed*11.:7.+25.*speed);
  p.xz+=vec2(cos(a),sin(a))*r;
  st=vec2(0);alpha=0.;
  if(dust){
   p.y+=t*(2.+rand(seed+17.)*9.);
   st=vec2((k==1||k==2||k==4)?1.:-1.,(k==2||k==4||k==5)?1.:-1.);
   p+=(rightV*st.x+upV*st.y)*(.24+sqrt(t)*(4.+size*7.));
   alpha=smoothstep(0.,.38,t)*(1.-smoothstep(.66,3.34,t))*.23;
   tint=mix(vec3(.276,.228,.178),vec3(.67,.628,.53),rand(seed+21.))+vec3(.52,.28,.07)*exp(-t*3.);
  }else{
   p.y+=t*(14.+rand(seed+27.)*31.-26.*t);
   vec3 bit=tetra[faces[k]];
   float ang=seed+age*6.;
   bit.xy=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*bit.xy;
   p+=size*bit;
   tint=vec3(.21,.176,.15)*(.51+floor(float(k)/3.)*.29+rand(seed)*.36);
   alpha=age>0.&&age<2.4?1.:0.;
  }
  gl_Position=alpha<.001?vec4(2.,2.,2.,1.):project(p);
  rangeV=length(eye-p)/690.;
 }`
 const frag=header+`
 in vec3 tint;in vec2 st;in float alpha,rangeV;out vec4 result;uniform int dustMode;
 void main(){
  if(dustMode==1){
   float v=max(0.,1.-dot(st,st));
   float gust=.81+.19*sin(16.*st.x+2.*sin(5.*st.y+time))*sin(11.*st.y-time);
   result=vec4(tint,v*v*alpha*gust);
  }else result=vec4(tint,rangeV);
 }`
 const program=pipeline(g,vertex,frag),points=new Float32Array(41*4)
 return (cam,age,aspect,blast)=>{
  if(age<0||age>3.4)return
  const u=program(cam,age,aspect)
  for(let j=0;j<41;j++)points.set(blast.samples[j],4*j)
  g.uniform4fv(u['samples[0]'],points)
  g.bindVertexArray(null);g.uniform1i(u.dustMode,0)
  if(age<2.5)g.drawArrays(g.TRIANGLES,0,12*315)
  g.depthMask(false);g.enable(g.BLEND)
  g.blendEquationSeparate(g.FUNC_ADD,g.FUNC_ADD)
  g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ZERO,g.ONE)
  g.uniform1i(u.dustMode,1)
  g.drawArrays(g.TRIANGLES,0,6*173)
  g.depthMask(true);g.disable(g.BLEND)
 }
}
