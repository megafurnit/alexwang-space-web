import {artEffects,impactEffects,drawDebris} from './destruction.js'
import {forestAtlas} from './trees.js'
import {waterline,tileWidth,cloudFloor,cloudTop} from './land.js'
import {TAU,total,rings,ringIndex,abs,swords,add,sub,scale,blend,side,unit,cross,radial,fract,noise,funnel,min,max,floor,sin,cos,hypot,PI} from './flight.js'
export {renderer,readBlade}
async function loadGLB(name){
 const response=await fetch('/models/qingzhu/Qingzhu_'+name+'.glb')
 if(!response.ok)throw Error('未找到飞剑模型')
 return response.arrayBuffer()
}
const header=`#version 300 es
precision highp float;
precision highp int;
uniform vec3 eye,rightV,upV,ahead;
uniform vec2 lens;
uniform float time;
const float sea=${waterline}.;
const vec3 sunDir=vec3(.39943,.17857,-.89923);
vec4 project(vec3 p){
 vec3 v=p-eye;
 float z=dot(v,ahead);
 return vec4(dot(v,rightV)*lens.x,dot(v,upV)*lens.y,1.00017*z-.16,z);
}
`
const screen=header+`
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,0,1);
}`
const sky=header+`
in vec2 uv;out vec4 result;
float hash(vec2 p){
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float n(vec2 p){
 vec2 v=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(v),hash(v+vec2(1,0)),f.x),mix(hash(v+vec2(0,1)),hash(v+1.),f.x),f.y);
}
float fb(vec2 p){
 float a=.51,s=0.;
 for(int i=0;i<5;i++){s+=a*n(p);p=mat2(1.64,1.23,-1.23,1.64)*p+1.9;a*=.5;}
 return s;
}
void main(){
 vec3 v=normalize(ahead+rightV*(2.*uv.x-1.)/lens.x+upV*(2.*uv.y-1.)/lens.y);
 float dist=length(v-sunDir);
 float glow=exp(-4.1*dist);
 float horizon=exp(-abs(v.y)*5.);
 vec3 col=mix(vec3(.44,.571,.64),vec3(.034,.091,.19),smoothstep(-.1,.65,v.y));
 col+=vec3(.13,.094,.061)*horizon;
 vec2 co=v.xz/(.18+max(v.y,-.11))*1.3+eye.xz*.00031+time*.005;
 float f=fb(co*.91+fb(co*.6));
 float silk=smoothstep(.37,.72,fb(co*vec2(.73,2.1)+f*1.79));
 vec3 wisps=mix(vec3(.26,.354,.444),vec3(.68,.74,.77),f);
 col=mix(col,wisps,silk*smoothstep(-.1,.09,v.y)*.74);
 col+=vec3(.59,.31,.114)*glow+vec3(.36,.26,.17)*exp(-17.*dist);
 col+=vec3(.94,.85,.65)*(1.-smoothstep(.016,.018,dist));
 // Ridgelines beyond the streamed mesh soften the horizon.
 float az=atan(v.x,-v.z);
 for(int i=0;i<3;i++){
  float k=float(i);
  float x=az*(4.+k*2.4)+eye.x*.00047+k*17.;
  float ridge=fb(vec2(x,2.+k*4.))*.245+fb(vec2(x*3.8,k))*.05-.047-k*.032;
  ridge-=(eye.y+12.)/(1900.-k*390.);
  float alpha=(1.-smoothstep(ridge-.001,ridge+.002,v.y))*smoothstep(-.16,.014,v.y)*(1.-smoothstep(65.,160.,eye.y));
  col=mix(col,vec3(.306,.426,.504)+vec3(.28,.135,.076)*glow-k*.047,.47*alpha);
 }
 col=mix(col,vec3(.23,.355,.437),1.-smoothstep(-.22,-.01,v.y));
 result=vec4(col,1);
}`
const blade=header+`
layout(location=0)in vec3 vertex;
layout(location=1)in vec3 paint;
layout(location=2)in vec3 normal;
layout(location=3)in vec4 origin;
layout(location=4)in vec4 heading;
layout(location=5)in vec2 details;
out vec4 shade;
void main(){
 vec3 x=heading.xyz;
 vec3 y=normalize(cross(abs(x.y)>.985?vec3(0,0,1):vec3(0,1,0),x));
 vec3 z=cross(x,y);
 float c=cos(heading.w),s=sin(heading.w);
 mat3 basis=mat3(x,y*c+z*s,z*c-y*s);
 vec3 p=origin.xyz+basis*(vertex*origin.w);
 vec3 N=basis*normal,V=normalize(eye-p);
 float rim=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.);
 float shine=pow(abs(dot(normalize(V+vec3(-.42,.73,.49)),N)),22.);
 vec3 refl=reflect(-V,normalize(N));
 float glint=pow(max(0.,dot(refl,sunDir)),68.);
 vec3 env=mix(vec3(.09,.17,.18),vec3(.55,.83,.88),smoothstep(-.12,.22,refl.y));
 vec3 color=paint*(.49+abs(N.y)*.43+rim*.51)+vec3(.76,1.,.93)*shine*.56;
 color+=glint*vec3(1.,.92,.65)+env*(.16+rim*.42);
 color+=vec3(.98,.61,.12)*details.y*(.25+rim);
 color=mix(color,vec3(.05,.18,.2),smoothstep(80.,240.,distance(eye,p))*.8);
 shade=vec4(color,min(.999,distance(eye,p)/690.));
 gl_Position=project(p);
}`
const lit=header+`in vec4 shade;out vec4 result;
void main(){result=shade;}`
// A world-space segment becomes a view-facing strip with a soft, tapered edge.
const beam=header+`
layout(location=0)in vec4 startP;
layout(location=1)in vec4 endP;
layout(location=2)in vec4 color;
out vec4 shade;out float across,rangeV;
void main(){
 bool atEnd=gl_VertexID==1||gl_VertexID==2||gl_VertexID==4;
 float k=gl_VertexID==0||gl_VertexID==1||gl_VertexID==5?-1.:1.;
 vec3 dir=endP.xyz-startP.xyz;
 vec3 p=atEnd?endP.xyz:startP.xyz;
 float w=atEnd?endP.w:startP.w;
 vec3 ortho=normalize(cross(dir,eye-p));
 float px=max(.0001,dot(p-eye,ahead))*lens.y;
 float limit=px*.00092;
 shade=vec4(color.rgb,color.a*min(1.,w/limit));
 gl_Position=project(p+ortho*k*max(limit,w));
 across=k;rangeV=distance(eye,p)/690.;
}`
const soft=header+`in vec4 shade;in float across,rangeV;out vec4 result;
void main(){
 float t=1.-abs(across);
 float glow=(.32*t*t+.93*pow(max(t,0.),6.))*shade.a;
 result=vec4(shade.rgb*glow,glow>.018?rangeV:1.);
}`
const stone=header+`
layout(location=0)in vec3 point;
layout(location=1)in vec3 info;
layout(location=2)in vec3 detail;
out vec3 world,biome,facing;
void main(){
 world=point;biome=info;facing=detail;
 if(info.z>2.5){
  float h=detail.z*(.85+.15*fract(info.z*113.));
  float u=detail.x-.5;
  float wind=.013*sin(time*1.7+point.x*.23+point.z*.31)*detail.y;
  world+=rightV*h*(u*(.68+.25*fract(info.z*51.))+wind)+vec3(0,detail.y*h,0);
 }
 gl_Position=project(world);
}`
const rock=header+`
in vec3 world,biome,facing;out vec4 result;
uniform sampler2D canopy,mirrorMap;
uniform int reflection;
float hash2(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rough(vec2 p){
 vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(hash2(a),hash2(a+vec2(1,0)),u.x),mix(hash2(a+vec2(0,1)),hash2(a+1.),u.x),u.y);
}
float grain3(vec2 p){
 return rough(p)*.56+rough(p*2.73+7.)*.27+rough(p*6.57-3.)*.17;
}
void main(){
 float d=length(world-eye),y=world.y;
 if(reflection==1&&y<=sea+.01)discard;
 vec3 sight=(world-eye)/max(d,.001);
 float sun=pow(max(0.,dot(sight,sunDir)),10.);
 vec2 p=world.xz;
 float snow=biome.x,warm=biome.y,kind=biome.z;
 vec3 col;
 if(kind<.5){
  vec3 norm=normalize(vec3(facing.x,1.,facing.z));
  float burn=clamp(facing.y-1.,0.,1.);
  vec2 uv=p+vec2(.43,1.45)*y;
  float grain=grain3(uv*.58)-.5;
  float large=grain3(p*.053+grain*.33);
  float shale=grain3(vec2(dot(p,vec2(.12,.17)),y*.28+large*5.8+grain*.93));
  vec3 n=normalize(norm+vec3(grain,.22*(shale-.55),shale-.48)*.72);
  float cliff=1.-smoothstep(.52,.94,n.y+grain*.33-(large-.5)*.44);
  vec3 grass=mix(vec3(.054,.136,.115),vec3(.27,.354,.18),large);
  grass=mix(grass,vec3(.391,.247,.123),warm*(.37+large*.53));
  grass=mix(grass,vec3(.117,.189,.188),snow);
  grass=mix(vec3(.46,.433,.322),grass,smoothstep(sea,sea+2.45,y+grain));
  vec3 stratum=mix(vec3(.062,.099,.119),vec3(.444,.409,.345),shale*.9+.4*grain);
  float split=abs(grain3(uv*.1+vec2(.21,1.)*shale)-.46);
  stratum*=.59+.47*smoothstep(.006,.062,split);
  col=mix(grass,stratum,cliff);
  float frost=smoothstep(-21.,4.,y+large*16.+grain*15.-cliff*33.)*snow;
  col=mix(col,vec3(.73,.802,.86),frost);
  col=mix(col,vec3(.056,.041,.036)+shale*.076,burn);
  float diffuse=max(0.,dot(n,sunDir));
  col*=vec3(.41,.56,.68)+vec3(1.18,.84,.55)*diffuse;
  col*=(.8+.34*large+.4*grain)*(1.+kind*.88);
 }else if(kind<1.5){
  vec2 drift=vec2(time*.52,time*.29);
  float a=grain3(p*vec2(.31,1.7)+drift);
  float b=grain3(p*vec2(.73,2.5)-drift*.82);
  vec2 ripple=vec2(a-.5,b-.5);
  float fret=sin(dot(p,vec2(1.71,3.53))+a*6.5+time*1.8);
  vec3 N=normalize(vec3(ripple.x*.38,1.,ripple.y*.34+.048*fret));
  float fresnel=.16+.76*pow(1.-clamp(dot(-sight,N),0.,1.),3.);
  vec3 sheen=reflect(sight,N);
  float sparkle=pow(max(0.,dot(sheen,sunDir)),386.);
  vec4 proj=project(world);
  vec2 screen=proj.xy/proj.w*vec2(.5,-.5)+.5;
  vec3 reflectionColor=texture(mirrorMap,clamp(screen+ripple*vec2(.025,.087),.002,.998)).rgb;
  if(reflection==2)reflectionColor=vec3(.39,.493,.538);
  col=mix(vec3(.024,.143,.155)+vec3(.045,.129,.121)*(a+b)*.54,reflectionColor,fresnel);
  col+=vec3(1.,.75,.44)*(sparkle*1.5+pow(max(0.,dot(sheen,sunDir)),25.)*.22);
 }else{
  float id=kind-3.;
  vec2 tile=vec2(floor(fract(id*7.39)*4.),step(.36,warm+id*.15));
  vec4 leaf=texture(canopy,(tile+facing.xy)/vec2(4,2));
  if(leaf.a<.34)discard;
  float v=clamp(leaf.r/max(.34,leaf.a),0.,1.);
  float bark=leaf.g/max(.34,leaf.a);
  col=mix(vec3(.054,.166,.131),vec3(.188,.296,.139),id);
  col=mix(col,mix(vec3(.23,.072,.026),vec3(.478,.263,.089),id),smoothstep(.28,.92,warm+(.5-id)*.34));
  col=mix(col,vec3(.073,.145,.147),snow);
  col=mix(col,vec3(.759,.84,.904),smoothstep(.65,.86,v)*snow*smoothstep(.13,.52,facing.y));
  col=mix(vec3(.114,.077,.052),col,clamp(bark,0.,1.));
  col*=(.25+v*v*1.53+facing.y*.36)*(.68+.49*fract(id*179.));
  col+=vec3(.145,.085,.048)*sun*v*facing.y;
  col*=.78+.29*rough(p*.183);
 }
 float shadow=rough(p*.011+time*.014);
 if(kind<.5||kind>2.5)col*=.64+.55*shadow;
 float low=smoothstep(14.,67.,-y)*(1.-exp(-d*.007));
 float fog=1.-exp(-d*(.0021+.0018*low));
 float veil=grain3((p+time*vec2(1.2,.44))*.013+vec2(y*.02,0.));
 float valley=smoothstep(-4.,46.,-y+veil*28.)*(.05+.51*veil)*smoothstep(32.,246.,d);
 vec3 haze=vec3(.319,.446,.516)+sun*vec3(.302,.158,.074);
 col=mix(col,haze,min(1.,fog+valley*.47+smoothstep(430.,665.,d)*.44));
 col+=vec3(.18,.196,.195)*valley;
 result=vec4(col,min(.999,d/690.));
}`
const blur=header+`
in vec2 uv;uniform sampler2D image0;uniform vec2 stepUV;uniform int first;out vec4 result;
void main(){
 vec3 c=vec3(0);
 for(int i=-5;i<=5;i++){
  vec3 v=texture(image0,uv+stepUV*float(i)).rgb;
  if(first==1)v=max(v-.55,vec3(0.));
  c+=v*(6.-abs(float(i)))/36.;
 }
 result=vec4(c,1);
}`
const finish=header+`
in vec2 uv;uniform sampler2D image0,image1;out vec4 result;

// The alpha channel of the scene is the distance to the first opaque surface.
// March only through the part of the cloud slab lying in front of that pixel.
uniform highp sampler3D volume;
uniform vec4 holes[18];
uniform int punctures;
uniform vec3 cutMin,cutMax,impact;
uniform float pulse,cinematic,storm,stormFlash;
float mistNoise(vec3 p){return texture(volume,p/64.).r;}
float field(vec3 p){
 p.x+=time*.94;
 vec3 q=p*vec3(.029,.042,.029);
 q+=vec3(.57,.34,.71)*mistNoise(q*1.35);
 return mistNoise(q)*.55+mistNoise(q*2.26)*.27+mistNoise(q*5.12)*.12+mistNoise(q*11.4)*.06;
}
vec3 throughCloud(vec3 col,vec3 ray,float depth){
 const float bottom=${cloudFloor}.,top=${cloudTop}.;
 float vy=abs(ray.y)<.0001?.0001:ray.y;
 float a=(bottom-eye.y)/vy,b=(top-eye.y)/vy;
 float lo=max(0.,min(a,b)),hi=min(depth,max(a,b));
 if(hi<=lo)return col;
 float span=min(hi-lo,216.);
 float stepSize=span/14.;
 float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float trans=1.;
 vec3 radiance=vec3(0);
 for(int i=0;i<14;i++){
  float dist=lo+(float(i)+jitter)*stepSize;
  vec3 p=eye+ray*dist;
  float y=(p.y-bottom)/(top-bottom);
  float base=field(p);
  float density=smoothstep(.31,.685,base-.29*pow(abs(2.*y-1.),2.));
  if(density<.004)continue;
  float empty=0.;
  if(punctures>0&&all(greaterThan(p,cutMin))&&all(lessThan(p,cutMax)))for(int j=0;j<18;j++){
   if(j>=punctures)break;
   float r=holes[j].w;
   empty=max(empty,1.-smoothstep(r*.6,r+1.,length(p-holes[j].xyz)));
  }
  float cover=1.-exp(-density*(1.-empty)*stepSize*.115*(1.-cinematic*.915));
  float scatter=.32*max(0.,base-field(p+sunDir*11.));
  float sunlight=clamp(y*.79+.49-.925*base+.075*ray.y+scatter,0.,1.);
  vec3 cloud=mix(vec3(.135,.254,.39),vec3(1.02,.985,.896),sunlight);
  cloud+=vec3(.085,.37,.275)*empty+vec3(.74,.421,.165)*pow(max(0.,dot(ray,sunDir)),14.)*(1.-density*.77);
  cloud+=pulse*vec3(1.,.63,.25)*exp(-length(impact-p)*.031);
  radiance+=cloud*trans*cover;
  trans*=1.-cover;
  if(trans<.012)break;
 }
 return radiance+col*trans;
}

void main(){
 vec4 scene=texture(image0,uv);
 vec3 color=scene.rgb;
 vec3 glow=texture(image1,uv).rgb;
 color+=glow*1.1;
 vec3 ray=normalize(ahead+rightV*(2.*uv.x-1.)/lens.x+upV*(2.*uv.y-1.)/lens.y);
 color=throughCloud(color,ray,690.*scene.a);
 if(pulse>0.){
  vec3 toHit=impact-eye;
  float front=max(0.,dot(toHit,ray));
  float delta=length(toHit-ray*min(690.*scene.a,front));
  color+=vec3(1.,.625,.17)*pulse*(.048+1.7*exp(-delta*.227)+.32*exp(-delta*.055));
 }
 if(storm>.001){
  float lum=dot(color,vec3(.27,.61,.12));
  float deep=smoothstep(9.,490.,690.*scene.a);
  vec3 rainColor=mix(color*vec3(.4,.65,.79),vec3(.173,.254,.326),deep*.54);
  color=mix(color,rainColor,storm*(1.-smoothstep(.61,1.,lum)));
  color+=stormFlash*vec3(.33,.41,.5)*(.25+.75*deep);
 }
 color*=1.-.63*dot(uv-.5,uv-.5);
 color=max(vec3(.0),color*1.07-.027);
 color=mix(color,vec3(dot(color,vec3(.22,.65,.13))),.075);
 result=vec4(color,1);
}`
function pipeline(g,vert,frag){
 const program=g.createProgram()
 for(const [type,source] of [[g.VERTEX_SHADER,vert],[g.FRAGMENT_SHADER,frag]]){
  const shader=g.createShader(type)
  g.shaderSource(shader,source);g.compileShader(shader)
  if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader))
  g.attachShader(program,shader);g.deleteShader(shader)
 }
 g.linkProgram(program)
 if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program))
 const u={}
 for(const key of ['eye','rightV','upV','ahead','lens','time','stepUV','image0','image1','first','volume','holes[0]','punctures','cutMin','cutMax','canopy','mirrorMap','reflection','impact','pulse','cinematic','storm','stormFlash','samples[0]','dustMode'])
  u[key]=g.getUniformLocation(program,key)
 return (cam,t,aspect)=>{
  g.useProgram(program)
  const a=unit(sub(cam.look,cam.eye)),b=side(a),c=cross(b,a),f=1/Math.tan(cam.fov*PI/360)
  g.uniform3fv(u.eye,cam.eye);g.uniform3fv(u.ahead,a);g.uniform3fv(u.rightV,b);g.uniform3fv(u.upV,c)
  g.uniform2f(u.lens,f/aspect,f);g.uniform1f(u.time,t)
  return u
 }
}
async function readBlade(name){
 const raw=await loadGLB(name)
 const end=20+new DataView(raw).getUint32(12,true)
 const doc=JSON.parse(new TextDecoder().decode(raw.slice(20,end))),out=[]
 function read(i){
  const a=doc.accessors[i],v=doc.bufferViews[a.bufferView]
  const C=a.componentType===5123?Uint16Array:Float32Array
  return new C(raw,end+8+(v.byteOffset||0)+(a.byteOffset||0),a.count*(a.type==='SCALAR'?1:3))
 }
 for(const part of doc.meshes[0].primitives){
  const a=part.attributes,p=read(a.POSITION),n=read(a.NORMAL),c=a.COLOR_0!=null&&read(a.COLOR_0)
  const color=doc.materials[part.material].pbrMetallicRoughness?.baseColorFactor||[1,1,1]
  for(const i of read(part.indices)){
   const j=i*3
   out.push(p[j],p[j+1],p[j+2])
   for(let k=0;k<3;k++)out.push((c?c[j+k]:color[k])**.56*(c?.91:part.material===3?1.25:.94))
   out.push(n[j],n[j+1],n[j+2])
  }
 }
 return new Float32Array(out)
}

// Keep a bounded GPU tile cache. Geometry is rebuilt from the world seed on return.
function terrainPass(g){
 const cache=new Map()
 const program=pipeline(g,stone,rock)
 const atlas=g.createTexture(),{width,height,rgba}=forestAtlas()
 g.activeTexture(g.TEXTURE0+3);g.bindTexture(g.TEXTURE_2D,atlas)
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,width,height,0,g.RGBA,g.UNSIGNED_BYTE,rgba)
 g.generateMipmap(g.TEXTURE_2D)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR)
 g.activeTexture(g.TEXTURE0)
 function create(land,i,j,lod){
  const {vertices,indices}=land.patch(i,j,lod)
  const vao=g.createVertexArray(),buf=g.createBuffer(),idx=g.createBuffer()
  g.bindVertexArray(vao)
  g.bindBuffer(g.ARRAY_BUFFER,buf);g.bufferData(g.ARRAY_BUFFER,vertices,g.STATIC_DRAW)
  for(let a=0;a<3;a++){
   g.enableVertexAttribArray(a);g.vertexAttribPointer(a,3,g.FLOAT,false,36,a*12)
  }
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,idx);g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW)
  return {vao,count:indices.length,dispose(){g.deleteBuffer(buf);g.deleteBuffer(idx);g.deleteVertexArray(vao)}}
 }
 return (land,cam,t,aspect,reflection,water)=>{
  const u=program(cam,t,aspect)
  g.uniform1i(u.canopy,3);g.uniform1i(u.mirrorMap,4);g.uniform1i(u.reflection,reflection)
  g.activeTexture(g.TEXTURE0+4);g.bindTexture(g.TEXTURE_2D,reflection===0?water.tex:atlas)
  const [x,,z]=cam.eye,ox=floor(x/tileWidth),oz=floor(z/tileWidth)
  const dir=unit(sub(cam.look,cam.eye))
  for(const [id,p] of cache){
   if(abs(p.i-ox)>7||abs(p.j-oz)>7||p.seed!==land.seed){
    p.dispose();cache.delete(id)
   }
  }
  for(let j=oz-6;j<=oz+6;j++)for(let i=ox-6;i<=ox+6;i++){
   const dx=(i+.5)*tileWidth-x,dz=(j+.5)*tileWidth-z
   const dist=hypot(dx,dz)
   if(dist>738||dx*dir[0]+dz*dir[2]-cam.eye[1]*dir[1]<-150)continue
   const key=i+','+j
   let tile=cache.get(key)
   const lod=dist<240?0:dist<418?1:2
   if(!tile||tile.revision!==land.revisions.get(key)||tile.lod>lod||(tile.lod<lod&&dist>(tile.lod===0?305:485))){
    tile?.dispose()
    tile={...create(land,i,j,lod),i,j,seed:land.seed,lod,revision:land.revisions.get(key)}
    cache.set(key,tile)
   }
   g.bindVertexArray(tile.vao)
   g.drawElements(g.TRIANGLES,tile.count,g.UNSIGNED_SHORT,0)
  }
 }
}
// A small tileable 3D texture keeps the cloud pass independent of map size.
function noiseTexture(g){
 const values=new Uint8Array(64**3)
 let rand=7351
 for(let i=0;i<values.length;i++){
  rand=(Math.imul(rand,1664525)+1013904223)>>>0
  values[i]=rand>>>24
 }
 const volume=g.createTexture()
 g.activeTexture(g.TEXTURE0+2);g.bindTexture(g.TEXTURE_3D,volume)
 g.texImage3D(g.TEXTURE_3D,0,g.R8,64,64,64,0,g.RED,g.UNSIGNED_BYTE,values)
 g.texParameteri(g.TEXTURE_3D,g.TEXTURE_MIN_FILTER,g.LINEAR)
 g.texParameteri(g.TEXTURE_3D,g.TEXTURE_MAG_FILTER,g.LINEAR)
 g.activeTexture(g.TEXTURE0)
 return volume
}
const gold=[1,.66,.22],jade=[.19,1,.76],hot=[1,.82,.33]
class Lines{
 constructor(){this.buffer=new Float32Array(12*28000)}
 line(a,b,w,c,alpha,end=w){
  this.buffer.set([...a,w,...b,end,...c,alpha],this.n*12)
  this.n++
 }
 gate(t,fade,origin){
  if(!fade)return
  const point=(a,r,z)=>add(origin,radial(a,r,z))
  // Fine central seal and five counter-rotating bands. Leave breathing room
  // between the sword silhouettes so the two directions remain legible.
  const seal=[[1.38,30,.35,.22],[2.36,36,.08,-.28],[3.94,18,0,.15]]
  const bands=rings.map((b,i)=>[b.radius-.9,68-10*i,-1.4,b.rate])
  for(const [r,num,z,rate] of [...seal,...bands]){
   const c=rate<0?gold:jade
   const a0=t*rate,v=fade*(r<5?1.48:.64)
   const count=192,thick=r<5?.13:.085
   for(let j=0;j<count;j++){
    const a=a0+j*TAU/count
    this.line(point(a,r,z),point(a+TAU/count,r,z),thick,c,v)
   }
   for(let j=0;j<num;j++){
    const a=a0+j*TAU/num
    this.line(point(a,r,z),point(a,r+(j%4?.16:.46),z),thick*.76,c,v)
    if(r<2||r===3.94||r>5&&j%6===0){
     const l=point(a-.42*TAU/num,r,z),u=point(a+.42*TAU/num,r,z),m=point(a,r+(r>5?1.13:.57),z)
     this.line(l,m,.1,c,v);this.line(m,u,.1,c,v)
    }
   }
  }
 }
 lightning(a,b,seed,weight,width=1){
  const dist=hypot(...sub(a,b)),amp=min(19.,dist*.17),n=dist>22?43:13
  if(dist<.08||weight<=.002)return
  const point=(j,f)=>{
   const v=seed+floor(j/f)*173+f*53
   return [noise(v)-.5,noise(v+1)-.5,noise(v+2)-.5]
  }
  let p=a
  for(let j=1;j<=n;j++){
   const u=j/n,v=j/5,m=seed+j*11
   const wander=blend(point(j,5),point(j+5,5),fract(v))
   const offset=scale(add(wander,point(j,1),.46),amp*min(1,sin(u*PI)*5))
   const q=j===n?b:add(blend(a,b,u),offset)
   const w=width*(.84+.29*noise(m))
   this.line(p,q,.175*w,[1,.902,.56],weight*2.21)
   this.line(p,q,.7*w,[1,.49,.028],weight*.44)
   this.line(p,q,1.85*w,[1,.36,.02],weight*.115)
   if(noise(m+82)<.205&&j+1<n){
    let r=q
    const side=add(scale(point(j+1,1),amp*1.7),sub(b,a),.063)
    for(let k=1;k<=4;k++){
     const end=add(add(r,side,.4),point(k+j*4,1),amp*.41)
     this.line(r,end,.137*w*(1-.13*k),gold,weight*(1-k*.188),.075*w)
     r=end
    }
   }
   p=q
  }
 }
 spray(origin,count,t,repeat){
  // Fragments follow ballistic arcs, with short streaks along their velocity.
  for(let i=0;i<count;i++){
   const seed=i*67+82,a=TAU*noise(seed),power=noise(seed+1)
   const u=repeat?fract(t*1.24+noise(seed+2)):t-.18*noise(seed+2)
   if(u<=0||u>1)continue
   const v=(repeat?3:8)+power*(repeat?10:21),lift=(repeat?6:10)+11*noise(seed+4)
   const point=s=>add(origin,[cos(a)*v*s,lift*s-15*s*s,sin(a)*v*s])
   const p=point(u)
   if(p[1]<=origin[1]-.4)continue
   this.line(p,point(max(0,u-.024-.025*power)),.062+.096*power,i%3?jade:hot,(1-u)*1.95,.01)
  }
 }
 cast(hit,t,light){
  const a=t-hit.t,p=hit.impact,v=a-.59
  if(v>=0&&v<1){
   this.spray(p,345,v,false)
   for(let j=0;j<3;j++){
    const u=v-j*.073
    if(u<0)continue
    const r=27*(1-Math.exp(-u*3)),axis=j===0?.15:.54
    const wave=k=>add(p,[r*cos(k),axis*sin(k)*r,r*sin(k)])
    for(let i=0;i<120;i++)this.line(wave(i*TAU/120),wave((i+1)*TAU/120),.46-u*.36,j?jade:gold,1.5*(1-u)**2)
   }
  }
  if(!light)return
  const flash=max(0,1-abs(v-.12)*2.45)
  const root=add(p,[6,94,-14])
  const seed=hit.seed+floor(t*11)*73
  if(flash)this.lightning(root,p,seed,light*flash,2.7)
  for(let j=0;j<6;j++){
   const angle=j*TAU/6+t*.31
   const tip=add(p,[cos(angle)*16,5+noise(j)*17,sin(angle)*16])
   this.lightning(tip,p,seed+j*31,light*max(0,1-abs(a-.6)*1.65)*.72,1.17)
  }
 }
 build(sim,light,poses){
  this.n=0
  this.gate(sim.time,sim.gate,sim.origin)
  if(sim.rain>.04&&sim.cam.eye[1]<145){
   const {eye,look}=sim.cam,F=unit(sub(look,eye)),R=side(F),U=cross(R,F)
   const level=sim.rain*min(1,(145-eye[1])*.024)
   for(let i=0;i<1250;i++){
    const z=3+noise(i*2+51)*46,t=sim.clock
    const p=add(add(add(eye,F,z),R,(fract(noise(i+120)+t*.077)-.5)*z*2.58),U,(fract(noise(i+1927)-t*(.49+noise(i+7)*.34))-.5)*z*1.52)
    this.line(p,add(p,[-.095,.47,.04]),.017,[.46,.63,.71],level*.26,.003)
   }
   if(light&&sim.flash>.018){
    const origin=add(add(eye,F,235),R,111*sin(floor(sim.clock/7.25)*13+2))
    this.lightning([origin[0]+28,128,origin[2]],[origin[0],-37,origin[2]],floor(sim.clock*8),light*sim.flash,2.64)
   }
  }
  const lengthGain=sim.mode==='river'?max(0,min(1,sim.stretch*.46)):0
  for(let i=0;i<total;i++){
   const {p,d,len,tail,roll}=sim.pose[i]
   poses.set([...p,len,...d,roll,tail,sim.pose[i].flare||0],10*i)
   if(sim.art&&(i===0||len<.3))continue
   const age=sim.age-swords[i].delay
   if(sim.mode==='launch'&&age>.06&&age<funnel&&i%2===0){
    let q=p
    for(let j=0;j<sim.trace.length;j++){
     const next=sim.trace[j].poses[i].p
     const w=.23*(1-j/6)
     this.line(q,next,w,jade,.39,w-.034)
     q=next
    }
   }else if(sim.mode==='river'&&i%4===0&&sim.trace.length){
    let q=p
    for(let j=0;j<sim.trace.length;j++){
     const next=sim.trace[j].poses[i].p
     const width=len*.136*(1-j/6)
     if(hypot(...sub(next,q))<16)this.line(q,next,width,jade,.46*(1-j/6),width*.73)
     q=next
    }
   }else this.line(add(p,d,.19*len),add(p,d,-tail*len),len*(sim.pose[i].flare?.153:.09+.044*lengthGain),jade,sim.pose[i].flare?.47:tail>.35?.22+.27*lengthGain:.54,.008)
  }
  if(sim.mode==='river'&&sim.boost>.02){
   const h=sim.wake,R=h.right,N=cross(R,h.dir)
   for(let i=0;i<168;i++){
    const a=i*2.3984,r=8+noise(i)*9
    const lag=fract(noise(379+i)-sim.time*1.7)*58
    const p=add(add(h.at(lag),R,r*cos(a)),N,r*sin(a))
    this.line(p,add(p,h.dir,-11),.16,jade,sim.boost*.75,.004)
   }
  }
  if(sim.blast)impactEffects(this,sim.blast,sim.clock,light)
  if(sim.art){artEffects(this,sim.art,light);return}
  if(sim.strike)this.cast(sim.strike,sim.time,light)
  if(sim.contact&&sim.mode==='river'){
   const [x,,z]=sim.splash
   this.spray(sim.splash,205,sim.time,true)
   for(let j=0;j<3;j++){
    const u=fract((sim.time-sim.splashTime)*1.4+j/3),r=12*u+.2
    const point=a=>{
     const X=x+cos(a)*r,Z=z+sin(a)*r
     return [X,sim.land.height(X,Z)+.55,Z]
    }
    for(let k=0;k<96;k++)this.line(point(k*TAU/96),point((k+1)*TAU/96),.35,j===0?gold:jade,1.7*(1-u))
   }
  }
  if(!light)return
  // Bridge neighbours in the live queue, even when recycled swords change slots.
  if(sim.mode==='river'){
   const q=sim.queue
   for(let i=0;i<light*6;i++){
    const clock=sim.time*2.65+i*.47,seed=floor(clock)*79+i*413
    const v=(.18+.65*sin(fract(clock)*PI))*light*.52
    const step=max(1,floor(q.length/(12+max(0,sim.stretch)*13)))
    let k=floor(noise(seed)*(q.length-4*step))
    for(let j=0;j<4;j++){
     const a=sim.pose[q[k]].p
     let n=k+step
     for(let tries=0;tries<9&&hypot(...sub(a,sim.pose[q[n]].p))>20;tries++)n=max(k+1,n-1-floor(noise(seed+tries)*step*.21))
     const b=sim.pose[q[n]].p
     if(hypot(...sub(a,b))<21)this.lightning(a,b,seed+j+floor(sim.time*12)*88,v,1+max(0,min(1.7,sim.stretch))*.58)
     poses[q[k]*10+9]=v;k=n
    }
   }
   return
  }
  for(let i=0;i<light*6;i++){
   const clock=sim.time*2+i*.47,seed=floor(clock)*79+i*413
   const angle=noise(seed)*TAU,v=(.25+.8*sin(fract(clock)*PI))*light*(sim.gate*.15+.36)
   let prev=ringIndex(0,angle,sim.time)
   for(let j=1;j<rings.length;j++){
    const idx=ringIndex(j,angle+.13*j,sim.time)
    const a=sim.pose[prev].p,b=sim.pose[idx].p
    if(hypot(...sub(a,b))<19)this.lightning(a,b,seed+j+floor(sim.time*13)*88,v)
    poses[prev*10+9]=v;poses[idx*10+9]=v;prev=idx
   }
  }
 }
}
function renderer(g,models){
 const debris=drawDebris(g,header,pipeline)
 const skies=pipeline(g,screen,sky),peaks=terrainPass(g),metal=pipeline(g,blade,lit)
 const rays=pipeline(g,beam,soft),blurPass=pipeline(g,screen,blur),finalPass=pipeline(g,screen,finish)
 const instances=g.createBuffer(),lines=g.createBuffer(),poses=new Float32Array(total*10),effects=new Lines()
 function attributes(buf,widths,index,offset=0,divisor=0){
  g.bindBuffer(g.ARRAY_BUFFER,buf)
  const stride=widths.reduce((a,b)=>a+b)*4
  for(const w of widths){
   g.enableVertexAttribArray(index)
   g.vertexAttribPointer(index,w,g.FLOAT,false,stride,offset)
   g.vertexAttribDivisor(index,divisor);offset+=w*4;index++
  }
 }
 function geometry(data,isSword=false,offset=0){
  const vao=g.createVertexArray();g.bindVertexArray(vao)
  attributes(g.createBuffer(),isSword?[3,3,3]:[3],0)
  g.bufferData(g.ARRAY_BUFFER,data,g.STATIC_DRAW)
  if(isSword)attributes(instances,[4,4,2],3,offset,1)
  return count=>{
   g.bindVertexArray(vao)
   g.drawArraysInstanced(g.TRIANGLES,0,data.length/(isSword?9:3),count)
  }
 }
 const heroMesh=geometry(models[0],true),swarmMesh=geometry(models[1],true,40)
 const cloudTexture=noiseTexture(g),scar=new Float32Array(72)
 const ribbons=g.createVertexArray();g.bindVertexArray(ribbons)
 attributes(lines,[4,4,4],0,0,1)
 g.bindVertexArray(null)
 let w=0,h=0,scene,ping,pong,msaa,mirror
 const samples=min(4,g.getParameter(g.MAX_SAMPLES))
 function target(W,H,multi,depth=false){
  const fb=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,fb)
  const buffers=[]
  function attachment(format,slot){
   const rb=g.createRenderbuffer();buffers.push(rb)
   g.bindRenderbuffer(g.RENDERBUFFER,rb)
   if(multi)g.renderbufferStorageMultisample(g.RENDERBUFFER,samples,format,W,H)
   else g.renderbufferStorage(g.RENDERBUFFER,format,W,H)
   g.framebufferRenderbuffer(g.FRAMEBUFFER,slot,g.RENDERBUFFER,rb)
  }
  let tex=null
  if(multi){
   attachment(g.RGBA8,g.COLOR_ATTACHMENT0);attachment(g.DEPTH_COMPONENT24,g.DEPTH_ATTACHMENT)
  }else{
   if(depth)attachment(g.DEPTH_COMPONENT24,g.DEPTH_ATTACHMENT)
   tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,tex)
   g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,W,H)
   for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.LINEAR)
   for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE)
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0)
  }
  if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('无法建立渲染缓冲')
  return {fb,tex,W,H,dispose(){for(const rb of buffers)g.deleteRenderbuffer(rb);g.deleteTexture(tex);g.deleteFramebuffer(fb)}}
 }
 function bind(dest){
  g.bindFramebuffer(g.FRAMEBUFFER,dest?.fb??null)
  g.viewport(0,0,dest?.W??w,dest?.H??h)
 }
 function texture(index,src){
  g.activeTexture(g.TEXTURE0+index);g.bindTexture(g.TEXTURE_2D,src.tex)
 }
 function upload(buf,array){
  g.bindBuffer(g.ARRAY_BUFFER,buf);g.bufferData(g.ARRAY_BUFFER,array,g.DYNAMIC_DRAW)
 }
 return function draw(sim,light,W,H){
  if(w!==W||h!==H){
   for(const x of [msaa,scene,ping,pong,mirror])x?.dispose()
   w=W;h=H
   msaa=target(w,h,true);scene=target(w,h)
   mirror=target(max(1,floor(w/3)),max(1,floor(h/3)),false,true)
   ping=target(max(1,w>>2),max(1,h>>2));pong=target(ping.W,ping.H)
  }
  const args=[sim.cam,sim.clock,w/h]
  effects.build(sim,light,poses)
  upload(instances,poses);upload(lines,effects.buffer.subarray(0,effects.n*12))
  function world(dst,camera,reflection){
   const viewArgs=[camera,sim.clock,w/h]
   bind(dst);g.clear(g.DEPTH_BUFFER_BIT)
   g.bindVertexArray(null);skies(...viewArgs);g.drawArrays(g.TRIANGLES,0,3)
   g.enable(g.DEPTH_TEST)
   peaks(sim.land,...viewArgs,reflection,mirror)
   metal(...viewArgs);swarmMesh(total-1);heroMesh(1)
   if(sim.blast&&reflection!==1)debris(camera,sim.clock-sim.blast.at,w/h,sim.blast)
   g.depthMask(false);g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);g.blendEquationSeparate(g.FUNC_ADD,g.MIN)
   rays(...viewArgs);g.bindVertexArray(ribbons);g.drawArraysInstanced(g.TRIANGLES,0,6,effects.n)
   g.bindVertexArray(null);g.disable(g.BLEND);g.disable(g.DEPTH_TEST);g.depthMask(true)
  }
  const reflect=sim.cam.eye[1]<cloudTop
  if(reflect){
   const flip=([x,y,z])=>[x,2*waterline-y,z]
   world(mirror,{eye:flip(sim.cam.eye),look:flip(sim.cam.look),fov:sim.cam.fov},1)
  }
  world(msaa,sim.cam,reflect?0:2)
  g.bindFramebuffer(g.DRAW_FRAMEBUFFER,scene.fb)
  g.blitFramebuffer(0,0,w,h,0,0,w,h,g.COLOR_BUFFER_BIT,g.NEAREST)
  const u=blurPass(...args)
  for(const [src,dest,dx,dy] of [[scene,ping,1.55/w,0],[ping,pong,0,2.7/h]]){
   bind(dest);texture(0,src)
   g.uniform2f(u.stepUV,dx,dy);g.uniform1i(u.first,src===scene?1:0);g.drawArrays(g.TRIANGLES,0,3)
  }
  bind(null);const out=finalPass(...args)
  texture(0,scene);texture(1,pong);g.uniform1i(out.image1,1)
  g.activeTexture(g.TEXTURE0+2);g.bindTexture(g.TEXTURE_3D,cloudTexture);g.uniform1i(out.volume,2)
  g.uniform1f(out.storm,sim.rain*(1.-0.6*max(0.,min(1.,(sim.cam.eye[1]-100)/60))))
  g.uniform1f(out.stormFlash,light*.5*sim.flash)
  const cut=sim.art
  g.uniform1f(out.cinematic,cut&&cut.style!==1?cut.power:0)
  const burst=sim.strike,age=burst?sim.time-burst.t:10
  const shock=sim.blast?max(0,1-(sim.clock-sim.blast.at)*1.64):0
  g.uniform3fv(out.impact,shock?sim.blast.point:burst?.impact||[0,0,0])
  g.uniform1f(out.pulse,light*.5*max(shock*1.24,1-abs(age-.72)*3.25))
  const holes=sim.art?sim.art.holes:sim.mode==='river'?sim.holes:[]
  if(holes.length){
   const lower=[Infinity,Infinity,Infinity],upper=[-Infinity,-Infinity,-Infinity]
   holes.forEach(({p,t},i)=>{
    const r=sim.art?26:19*min(1,(7+t-sim.time)*.4)
    scar.set([...p,r],i*4)
    for(let axis=0;axis<3;axis++){
     lower[axis]=min(lower[axis],p[axis]-r-1)
     upper[axis]=max(upper[axis],p[axis]+r+1)
    }
   })
   g.uniform3fv(out.cutMin,lower);g.uniform3fv(out.cutMax,upper)
  }
  g.uniform1i(out.punctures,holes.length);g.uniform4fv(out['holes[0]'],scar)
  g.drawArrays(g.TRIANGLES,0,3)
 }
}
