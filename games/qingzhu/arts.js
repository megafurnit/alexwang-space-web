import {swords,total,add,sub,scale,blend,unit,cross,clamp,abs,TAU,PI,min,max,hypot,sin,cos,noise} from './flight.js'
export {artNames,invokeArt,finishArt,artCamera}
const artNames=['横扫千军','破云斜刺','开山纵劈']
const cubic=x=>{x=clamp(x);return x*x*(3-2*x)}
const camMix=(a,b,t)=>({eye:blend(a.eye,b.eye,t),look:blend(a.look,b.look,t),fov:a.fov+(b.fov-a.fov)*t})
const artCamera=(eye,look,fov)=>({eye,look,fov})
const crackAt=[3.16,3.78,3.57]
function invokeArt(sim,style){
 if(style<0||style>2||!Number.isInteger(style))return
 if(sim.art||sim.mode==='launch'||sim.mode==='return'||sim.strike){sim.pendingArt=style;return}
 sim.pendingArt=null
 sim.art=new SwordArt(sim,style)
 sim.mode='giant'
}
function finishArt(sim){
 const a=sim.art
 if(!a)return
 sim.mode=a.previous;sim.cam=a.before;sim.pose=a.source;sim.gate=a.gate
 sim.trace=[];sim.art=null
}
// All three moves use the original hero mesh. Its local pivot sits at the
// crossguard, its tip is +.867 along X, and the hilt extends to -.217.
class SwordArt{
 constructor(sim,style){
  this.previous=sim.mode;this.source=sim.pose;this.before=sim.cam;this.gate=sim.gate
  this.style=style;this.t=0;this.hit=crackAt[style];this.duration=this.hit+3.12
  this.holes=[];this.history=[];this.impacted=false
  const base=sim.mode==='idle'?sim.origin:sim.wake.head
  // Pick an exposed rocky shelf in front of the current array. Prefer solid
  // ground and avoid obscuring the contact point behind a nearer ridge.
  let best=-Infinity
  for(let j=0;j<7;j++)for(let i=-5;i<=5;i++){
   const x=base[0]+i*22,z=base[2]-63-j*19
   const y=sim.land.height(x,z)
   let risk=0
   for(const [side,reach] of [[35,162],[72,155],[-30,121]]){
    for(let d=1;d<9;d++){
     const u=d/9
     risk+=max(0,sim.land.field(x+side*u,z+reach*u)[0]+7-y-u*64)
    }
   }
   const merit=-abs(i)*1.5-j*.68-abs(y+10)*.48-risk*2.4+(y< -47?-50:0)-32*sim.land.damage(x,z,true)
   if(merit>best){best=merit;this.hitPoint=[x,y,z]}
  }
  this.length=style===1?146:125
  this.seed=sim.time*23+style
  this.sword=this.path(0)
 }
 path(t){
  const type=this.style,c=this.hitPoint,L=this.length
  let p,d,roll
  const charge=cubic(t/2.36)
  if(type===0){
   const k=cubic((t-2.61)/1.1)
   const a=-1.26-.19*charge+2.9*k
   d=unit([sin(a),-.205,-cos(a)])
   p=add(c,[0,15+6*(1-charge)+5*k*k,76])
   roll=1.36-.34*k
  }else if(type===1){
   d=unit([.57,-.94,-.18])
   const descent=clamp((t-2.32)/1.46)
   const rest=clamp((t-this.hit)/.38)
   const start=247+19*charge
   const dist=start*(1-descent**2.28)-28*(1-(1-rest)**3)
   p=add(c,d,-(dist+.867*L))
   roll=.36*(1-descent)+.15*sin(t*2.)
  }else{
   const a=1.05+.28*charge-2.11*cubic((t-2.62)/.99)
   d=unit([cos(a),sin(a),-.12])
   p=add(c,[-53,52+8*(1-charge),9])
   roll=.12+.15*sin(t)
  }
  const sideV=unit(cross([0,1,0],d)),norm=cross(d,sideV)
  const edge=add(scale(norm,cos(roll)),sideV,-sin(roll))
  const tip=add(p,d,.867*L)
  return {p,d,len:L,roll,tip,edge}
 }
 camera(sim,aspect){
  const {style:k,t,hit,hitPoint:c,sword:s}=this
  const u=cubic((t-1)/2.45),w=cubic((t-hit)/1.96)
  let eye,look,fov
  if(k===0){
   look=blend(add(s.p,s.d,34),add(c,[0,12,18]),.4+.6*u)
   eye=add(c,[-76+155*u,48+39*u-25*w,184-36*u+11*w])
   eye[1]=min(71,eye[1])
   fov=50+12*u-9*w
  }else if(k===1){
   const fall=cubic((t-2.2)/1.51)
   look=blend(add(s.tip,s.d,-48),add(c,[-13,18,0]),cubic((t-hit+.06)/.52))
   eye=add(look,[103-65*fall-87*w,7+41*fall+38*w,161+2*fall-28*w])
   fov=52+15*fall-12*w
  }else{
   const sweep=cubic((t-2.4)/1.21)
   look=blend(add(s.p,s.d,37),add(c,[-12,21,3]),sweep)
   eye=add(look,[-87+113*u+32*w,-42+78*u+20*w,154+14*chargeOut(t)-17*w])
   eye[1]=min(72,eye[1])
   fov=54+6*sweep-9*w
  }
  const extra=1/min(1,aspect*1.04)
  eye=add(look,sub(eye,look),extra)
  const jolt=max(0,t-hit)
  const shake=t>=hit?1.85*Math.exp(-5.2*jolt):0
  eye[0]+=shake*sin(t*68);eye[1]+=shake*cos(t*79)
  eye[1]=max(eye[1],sim.land.height(eye[0],eye[2])+10)
  // Keep the cut visible as the camera sweeps past nearby ridges.
  const focus=blend(look,c,cubic((t-hit+.56)/.5))
  let lift=0
  for(let j=1;j<=17;j++){
   const u=j/18,p=blend(focus,eye,u)
   lift=max(lift,(sim.land.height(p[0],p[2])+min(10,u*20)-p[1])/u)
  }
  eye[1]+=min(48,lift)
  const shot=artCamera(eye,look,fov)
  const shotIn=camMix(this.before,shot,cubic(t/1.57))
  return camMix(shotIn,this.before,cubic((t-hit-1.53)/1.59))
 }
 impact(sim){
  this.impacted=true
  const c=this.hitPoint,k=this.style
  const ends=k===0?[[-58,0,12],[57,0,11]]:k===1?[[-5,0,1],[9,0,-2]]:[[-36,0,8],[52,0,-7]]
  const a=add(c,ends[0]),b=add(c,ends[1])
  const width=k===1?25:k===0?12:15
  const samples=[]
  for(let i=0;i<=40;i++){
   const p=blend(a,b,i/40);p[1]=sim.land.height(p[0],p[2])+.95
   samples.push(p)
  }
  const cut=sim.land.carve(a,b,width,k===1?34:k===0?15:24)
  sim.blast={at:sim.clock,point:c,cut,samples,style:k}
 }
 advance(sim,dt,aspect){
  this.t+=dt
  const {t,hit,length:L}=this,s=this.path(t)
  this.sword=s
  if(t>=hit&&!this.impacted)this.impact(sim)
  this.history.push(s)
  if(this.history.length>14)this.history.shift()
  if(this.style===1&&t>2.4){
   for(let j=0;j<=24;j++){
    const p=add(s.tip,s.d,-j*6)
    if(p[1]<84||p[1]>148||this.holes.some(b=>abs(b.p[1]-p[1])<5))continue
    this.holes.push({p,t:sim.clock})
   }
  }
  const merge=cubic((t-.45)/1.25),release=cubic((t-hit-1.28)/1.53)
  this.power=merge*(1-release)
  sim.gate=this.gate*(1-cubic(t/.6)+cubic((t-hit-2.36)/.76))
  const transverse=cross(s.d,s.edge)
  sim.pose=swords.map((blade,i)=>{
   const o=this.source[i]
   const u=cubic((t-.6*blade.seed)/1.44)*(1-cubic((t-hit-1.18-.52*blade.seed)/1.42))
   if(u===0)return o
   if(i===0){
    const grow=cubic((t-.24)/1.28)*(1-cubic((t-hit-1.32)/1.29))
    const travel=cubic(t/.6)*(1-cubic((t-hit-2.54)/.52))
    return {p:blend(o.p,s.p,travel),d:unit(blend(o.d,s.d,travel)),roll:s.roll,len:o.len+(L-o.len)*grow,tail:.14,flare:.12*grow}
   }
   const a=blade.phase+t*3.48+u*5.2
   const radius=(1-u)*(21+17*blade.seed)+3.1*blade.width
   const pos=add(s.p,s.d,L*(noise(i+513)*.98-.143))
   const ring=add(scale(s.edge,cos(a)),transverse,sin(a))
   const p=add(blend(o.p,pos,u),ring,radius*u)
   const d=unit(blend(o.d,s.d,u))
   return {p,d,len:o.len*(1-.963*u*u),tail:1.2+u*1.3,flare:.3*sin(u*PI),roll:o.roll}
  })
  sim.cam=this.camera(sim,aspect)
  if(t>=this.duration)finishArt(sim)
 }
}
function chargeOut(t){return 1-cubic((t-1.6)/1.2)}
