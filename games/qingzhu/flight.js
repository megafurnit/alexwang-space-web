// World coordinates in metres. Each new array is built ahead of the last flight.
import {Land,cloudFloor,cloudTop} from './land.js'
export {forms,TAU,total,rings,ringIndex,abs,swords,add,sub,scale,blend,side,unit,cross,radial,fract,noise,Flight,titles,clamp,funnel,min,max,floor,sin,cos,hypot,PI}
const { sin, cos, sqrt, hypot, PI, min, max, floor, exp, abs } = Math
const TAU=2*PI, total=2304,baseSpan=78
// Larger rings carry more blades. A band's width is independent of its neighbours.
const rings=[
 {radius:21,rate:-.165,count:672},
 {radius:17.25,rate:.204,count:568},
 {radius:13.5,rate:-.246,count:472},
 {radius:9.75,rate:.31,count:352},
 {radius:6,rate:-.377,count:240}
]
let offset=0
for(const ring of rings){ring.start=offset;offset+=ring.count}
if(offset!==total)throw Error('剑阵数量不匹配')
const gap=.66, funnel=2.55, launchTime=(rings.length-1)*gap+.56+funnel, cruise=23
const clamp=(x,a=0,b=1)=>max(a,min(x,b))
const mix=(a,b,u)=>a+(b-a)*u
function ease(x){x=clamp(x);return x*x*(3-2*x)}
const damp=(a,b,rate,dt)=>mix(a,b,1-exp(-rate*dt))
const add=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
const sub=(a,b)=>add(a,b,-1)
const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
const blend=(a,b,u)=>[mix(a[0],b[0],u),mix(a[1],b[1],u),mix(a[2],b[2],u)]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>scale(a,1/(hypot(...a)||1))
const up=[0,1,0],zero=[0,0,0],forward=[0,0,-1]
const side=d=>unit(cross(d,up))
const radial=(a,r,z=0)=>[cos(a)*r,sin(a)*r,z]
const fract=x=>x-floor(x)
const noise=i=>fract(sin(i*57.217+1.51)*43758.547)
const shot=(eye,look,fov=43)=>({eye,look,fov})
const between=(a,b,u)=>shot(blend(a.eye,b.eye,u),blend(a.look,b.look,u),mix(a.fov,b.fov,u))
const boom=unit([.62,.205,.785]),view=scale(boom,-1),acrossView=side(view),viewUp=cross(acrossView,view)
function ringIndex(r,angle,time){
 const band=rings[r]
 return band.start+floor(fract((angle-time*band.rate-r*.113)/TAU)*band.count)
}
const swords=rings.flatMap((band,ring)=>Array.from({length:band.count},(_,j)=>{
 const i=band.start+j,seed=noise(i)
 const angle=TAU*(j+.88*seed)/band.count+ring*.113
 const radius=band.radius+1.32*(seed-.5)+.27*sin(5*angle+ring)
 const delay=ring*gap+.56*noise(i+42)
 return {ring,angle,delay,seed,phase:TAU*noise(i+84),radius,
   width:sqrt(noise(i+321)),size:i===0?3.35:1.18+1.04*noise(i+50),
   z:i===0?5.3:1.43*sin(angle*3+ring*.64)+3.2*(noise(i+272)-.5)}
}))
function arrayPose(s,time,center=zero){
 const a=s.angle+time*rings[s.ring].rate+.009*sin(time*.73+s.phase)
 const r=s.radius+.17*sin(s.phase+time*1.4)
 const z=s.z+.46*sin(time+s.phase)
 const p=add(center,radial(a,r,z))
 const d=unit(radial(a+.14*sin(s.phase+time*.46),1,-.39-.31*sin(s.phase+time*.45)))
 return {p,d,len:s.size,roll:.18+.27*sin(s.phase+time*.72),tail:.25}
}
// Bound the turn in radians, then ease into the fixed target. Reversals take
// a visible arc even if the two directions are exactly opposite.
function faceTarget(dir,target,dt){
 const c=clamp(dot(dir,target),-1,1)
 if(c>.9999999)return target
 const angle=Math.acos(c)
 const step=min(6.6*dt,angle*(1-exp(-10.5*dt)))
 const bend=c<-.9999?(abs(dir[1])>.75?acrossView:up):target
 const tangent=unit(add(bend,dir,-dot(dir,bend)))
 return add(scale(dir,cos(step)),tangent,sin(step))
}
// Cache the path by distance, not frame count. A bend reaches the tail after the head.
class Wake{
 constructor(origin=zero){
  this.right=[1,0,0];this.axes=Array(448).fill(this.right)
  this.head=origin;this.dir=forward;this.distance=0;this.last=0
  this.history=Array.from({length:448},(_,i)=>add(origin,forward,i-447))
 }
 lateral(lag,axis){
  // Use a parallel-transported frame to keep the ribbon steady at vertical.
  const idx=this.history.length-1-Math.round(lag)
  const ref=this.axes[idx]||this.right
  return unit(add(ref,axis,-dot(axis,ref)))
 }
 move(dir,ds){
  this.right=unit(add(this.right,dir,-dot(this.right,dir)))
  const old=this.distance
  this.distance+=ds;this.dir=dir
  while(this.last+1<=this.distance){
   this.history.push(add(this.head,dir,++this.last-old))
   this.history.shift();this.axes.push(this.right);this.axes.shift()
  }
  this.head=add(this.head,dir,ds)
 }
 at(lag){
  const f=this.distance-this.last
  if(lag<=f)return add(this.head,this.dir,-lag)
  const k=lag-f,i=this.history.length-1-floor(k)
  return blend(this.history[i],this.history[i-1],fract(k))
 }
}
const forms=['剑河','双龙阵','雁翎阵','护体阵']
const titles=['全阵','侧掠','入阵','剑锋','阵心']
class Flight{
 constructor(){
  this.storm=false;this.rain=0;this.flash=0;this.burstAt=-20;this.boost=0
  this.clock=0;this.art=null;this.blast=null;this.pendingArt=null;this.cameraStyle=0
  this.form=0;this.weights=[1,0,0,0];this.spacing=1;this.aperture=1;this.strike=null
  this.origin=zero;this.land=new Land();this.holes=[];this.time=0;this.age=0;this.mode='idle';this.index=0;this.bag=[]
  this.shotAge=0;this.wake=new Wake();this.speed=cruise;this.wide=0
  this.pose=swords.map(s=>arrayPose(s,0));this.cam=this.idleCamera(1.78)
  this.gate=1;this.input=[0,0];this.held=false
 }
 idleCamera(aspect){
  const t=this.shotAge/8,dist=81/min(1,aspect*1.14)
  const local=(eye,look,fov)=>shot(add(this.origin,eye),add(this.origin,look),fov)
  switch(this.index){
   case 1:return local([dist*(.61-.35*t),6+5*sin(t*PI),dist*(.66+.26*t)],zero,46)
   case 2:return local([10+6*t,4*cos(t*PI),mix(51,8,ease(t))],[9+6*t,1,-4],54)
   case 3:{
    const {p,d,len}=this.pose[0],center=add(p,d,len*.29)
    const eye=add(add(center,unit(cross(d,[-d[1],d[0],0])),(3.6+.6*cos(t*PI))/min(1,aspect*.66)),d,1.1*sin(t*TAU))
    return shot(eye,center,43)
   }
   case 4:return local([sin(t*TAU)*3,cos(t*TAU)*2,31-6*t],zero,42)
   default:return local([0,0,dist*(1-.038*sin(PI*t))],zero,44)
  }
 }
 cut(index){
  if(index==null){
   if(!this.bag.length)this.bag=[0,1,2,3,4].filter(i=>i!==this.index)
   const k=floor(Math.random()*this.bag.length)
   index=this.bag.splice(k,1)[0]
  }
  this.index=index;this.shotAge=0
 }
 setForm(which){
  if(!Number.isInteger(which)||which<0||which>=forms.length)return
  this.form=which
  this.launch()
 }
 adjust(amount){
  this.spacing=clamp(this.spacing+amount,.6,1.65)
 }
 dash(){
  if(this.mode==='river'&&this.time-this.burstAt>1.35&&!this.contact)this.burstAt=this.time
 }
 cast(){
  if(this.art||this.strike||this.mode==='return'||this.mode==='launch')return false
  if(this.mode==='idle'&&this.index!==0&&!this.fixed)this.cut(0)
  const flying=this.mode==='river',h=this.wake
  const launch=flying?h.head:this.origin
  const aim=flying?add(launch,h.dir,32):add(this.origin,[24,0,-34])
  const floorY=this.land.height(aim[0],aim[2])
  // Keep high-altitude attacks visible. They detonate in the sky instead
  // of making a several-hundred-metre jump down to the ground.
  const height=max(floorY+.75,launch[1]-(flying?24:16))
  const impact=[aim[0],height,aim[2]]
  this.strike={impact,from:launch,t:this.time,ground:height-floorY<1,seed:floor(this.time*14)}
  return true
 }
 attackPose(s,i,base){
  const hit=this.strike
  if(!hit||i%6!==hit.seed%6)return base
  const t=this.time-hit.t-s.seed*.22
  if(t<=0||t>=1.5)return base
  const out=t<.62
  const u=out?t/.62:(t-.62)/.88
  const v=out?u*u:1-ease(u)
  const p=blend(base.p,hit.impact,v)
  const arc=(out?8:18)*sin(u*PI)
  p[0]+=arc*cos(s.phase+u)
  p[1]+=arc*(.76+.52*sin(s.phase))
  p[2]+=arc*sin(s.phase+u)
  p[1]=max(p[1],this.land.height(p[0],p[2])+1.1)
  const dir=unit(out?sub(hit.impact,base.p):sub(base.p,hit.impact))
  const d=unit(blend(base.d,dir,out?ease(u*4):1-ease((u-.68)/.32)))
  return {...base,p,d,flare:v,tail:mix(base.tail,5,v)}
 }
 launch(){
  if(this.art||this.mode==='river'||this.mode==='launch')return
  if(this.mode==='return'){this.queued=true;return}
  this.before=this.cam;this.mode='launch';this.age=0
  this.wake=new Wake(this.origin);this.level=forward;this.facing=forward;this.climb=0;this.straight=0;this.speed=cruise;this.wide=0
  this.weights=[1,0,0,0];this.fixed=false;this.trace=[];this.contact=false;this.splash=null
  this.kick=0;this.scatter=0;this.stretch=0;this.lastStick=[0,0]
  this.release=0;this.returning=new Map()
  this.queue=swords.map((_,i)=>i).sort((i,j)=>swords[i].delay-swords[j].delay)
  this.ranks=new Float32Array(total)
  this.queue.forEach((id,rank)=>this.ranks[id]=rank/(total-1))
  this.span=baseSpan;this.viewLook=null;this.boomLength=0;this.lift=0;this.holes=[]
 }
 recall(close=false){
  this.queued=false;this.fixed=close
  if(this.mode==='return'){this.nextClose=close;return}
  if(this.mode==='idle'){
   this.cut(close?3:0);return
  }
  this.nextClose=close
  const h=this.wake,head=h.head
  this.strike=null
  this.before=this.cam;this.orig=this.pose
  // Build the next array in the current landscape. Low dives level out over
  // the ground rather than putting the destination inside a mountain.
  const low=head[1]-this.land.height(head[0],head[2])<57
  this.approach=(this.contact||low&&h.dir[1]<-.25)?this.level:h.dir
  const dest=add(head,this.approach,86)
  let safe=-Infinity
  for(let x=-30;x<=30;x+=10)for(let z=-145;z<=90;z+=10){
   const y=this.land.field(dest[0]+x,dest[2]+z)[0]
   safe=max(safe,y+(abs(z)<=25?36:16))
  }
  dest[1]=max(dest[1],safe,-14)
  if(dest[1]>cloudFloor-27&&dest[1]<cloudTop+29){
   dest[1]=safe<=cloudFloor-27&&this.approach[1]<=0?cloudFloor-27:cloudTop+29
  }
  this.origin=dest
  this.pace=67+.14*this.span
  this.flareTime=max(1.28,hypot(...sub(dest,head))/73)
  this.buildTime=0
  this.entries=swords.map((s,i)=>{
   const follow=this.mode==='river'&&!this.returning.has(i)&&this.weights[3]<.45
   const lag=follow?this.lag(s,this.ranks[i]):0
   const delay=follow?lag/this.pace:(.18+s.seed*.84)
   const offset=sub(this.orig[i].p,h.at(lag))
   const start=follow?add(head,offset):this.orig[i].p
   const duration=this.flareTime+.21*s.seed
   this.buildTime=max(this.buildTime,delay+duration)
   const c1=add(start,this.approach,min(38,this.pace*duration/3))
   return {delay,duration,offset,lag,start,c1,follow}
  })
  this.mode='return';this.age=0;this.gate=0;this.contact=false
 }
 // Feed the existing wake into the new array. Each blade reaches the mouth
 // of the fan at its own time, then bends outward to its rotating slot.
 assemble(s,i){
  const h=this.wake,old=this.orig[i],e=this.entries[i]
  const u=clamp((this.age-e.delay)/e.duration)
  const target=arrayPose(s,this.time,this.origin)
  if(u===1)return target
  let p,d
  if(this.age<e.delay){
   if(e.follow){
    const lag=max(0,e.lag-this.age*this.pace)
    p=add(h.at(lag),e.offset)
    const dir=unit(sub(h.at(max(0,lag-.6)),h.at(lag+.6)))
    d=unit(blend(old.d,dir,ease(this.age/.19)))
   }else{
    p=add(e.start,this.approach,this.age*13)
    d=unit(blend(old.d,this.approach,ease(this.age/.29)))
   }
  }else{
   const a=e.follow?e.start:add(e.start,this.approach,e.delay*13)
   const b=e.c1
   const pin=sub(target.p,this.origin),spin=rings[s.ring].rate
   const wing=add(scale(pin,1.24),[-pin[1],pin[0],0],-spin*.98)
   const c=add(blend(h.head,this.origin,.79),wing)
   const ab=blend(a,b,u),bc=blend(b,c,u),cd=blend(c,target.p,u)
   const l=blend(ab,bc,u),r=blend(bc,cd,u)
   p=blend(l,r,u)
   const launch=unit(blend(old.d,this.approach,ease(e.delay/.19)))
   d=unit(blend(unit(blend(launch,unit(sub(r,l)),ease(u/.14))),target.d,ease((u-.74)/.26)))
  }
  p[1]=max(p[1],this.land.height(p[0],p[2])+1.05)
  const settle=ease((u-.58)/.42)
  return {p,d,len:mix(old.len,target.len,settle),roll:mix(old.roll,target.roll,settle),
    tail:mix(old.tail+sin(u*PI)*1.45,target.tail,settle),flare:.42*sin(PI*u)}
 }
 regroup(aspect){
  const t=clamp(this.age/this.buildTime)
  this.pose=swords.map((s,i)=>this.assemble(s,i))
  this.gate=ease((this.age-.38)/this.flareTime)
  const anchor=blend(this.wake.head,this.origin,ease(this.age/(this.flareTime*1.33)))
  const look=blend(this.before.look,anchor,ease(this.age/(this.flareTime*1.5)))
  const end=81/min(1,aspect*1.14)
  const ray=sub(this.before.eye,this.before.look)
  const distance=mix(hypot(...ray),end,ease(t))+31*sin(t*PI)
  const axis=unit(blend(unit(ray),[0,0,1],ease((t-.24)/.76)))
  const eye=add(look,axis,distance)
  eye[1]=max(eye[1],this.land.height(eye[0],eye[2])+8)
  this.cam=shot(eye,look,mix(this.before.fov,44,ease(t))+5*sin(t*PI))
  if(t===1){
   this.mode='idle';this.cut(this.nextClose?3:0)
   this.orig=this.entries=null;this.wake=new Wake(this.origin);this.returning.clear()
   this.cam=this.idleCamera(aspect)
   if(this.queued)this.launch()
  }
 }
 // A sustained vertical command pitches all the way through the cloud deck.
 steer(dt){
  const fly=this.mode==='river',h=this.wake
  const [sx,sy]=fly?this.input:[0,0]
  const strength=min(1,hypot(sx,sy)),active=strength>.08
  const stick=active?unit(add(scale(acrossView,sx),up,sy)):this.level
  // Steering is absolute in the fixed view plane. With a partial drag the
  // remaining component points into the landscape, so diagonal dives work too.
  const tilt=PI*.5*ease((strength-.08)/.89)
  const depth=unit([view[0],0,view[2]])
  let target=active?add(scale(stick,sin(tilt)),depth,cos(tilt)):this.level
  if(active&&hypot(target[0],target[2])>.16)this.level=unit([target[0],0,target[2]])
  if(target[1]>0){
   const v=ease((h.head[1]-410)/55)
   target=unit(blend(target,this.level,v))
  }
  const impulse=hypot(sx-this.lastStick[0],sy-this.lastStick[1])
  this.lastStick=[sx,sy]
  if(impulse>.39)this.kick=max(this.kick,min(1,impulse*.74))
  const prev=this.facing
  // The hand solver has its own adaptive smoothing and camera latency.
  this.facing=faceTarget(prev,target,this.handActive&&active?dt*1.28:dt)
  this.climb=Math.asin(clamp(this.facing[1],-1,1))
  const steerForce=hypot(...sub(this.facing,prev))/max(.001,dt)
  const burst=max(this.kick,min(.8,steerForce*.19))
  this.scatter=damp(this.scatter,burst,burst>this.scatter?11:3.8,dt)
  this.kick*=exp(-3*dt)
  const rising=abs(this.facing[1])
  const dashAge=this.time-this.burstAt
  this.boost=fly?ease(dashAge/.16)*ease((1.16-dashAge)/.58):0
  this.speed=damp(this.speed,fly?(this.held?56+7*rising:21)+this.boost*75:cruise,3.4+this.boost*4,dt)
  const steady=fly&&steerForce<.31&&!this.contact
  this.straight=steady?this.straight+dt:0
  const progress=1-exp(-this.straight/3.6)
  const pull=steady?progress*(this.held?1:.46):0
  this.wide=damp(this.wide,pull,steady?2.4:2.8,dt)
  const goal=(baseSpan+(219+46*rising)*this.wide)*(1-.52*this.weights[2]-.78*this.weights[3])
  // The tail always advances as the ribbon unfurls, even at cruising speed.
  this.span=min(this.span+this.speed*dt*.74,damp(this.span,goal,goal>this.span?2.3:1.65,dt))
  this.stretch=(this.span-baseSpan)/baseSpan
  const level=this.level
  let dir=this.facing.slice()
  const ds=this.speed*dt,land=this.land
  const probe=add(h.head,dir,ds)
  const floorY=land.height(probe[0],probe[2])
  if(fly&&active&&sy<-.12&&probe[1]<floorY+1.1){
   if(!this.contact){
    this.splashTime=this.time
    this.splash=[probe[0],floorY,probe[2]]
    const target=add(this.splash,up,1.05),gap=sub(target,h.head)
    if(hypot(...gap)>.001)h.move(unit(gap),hypot(...gap))
   }
   this.contact=true
  }else{
   this.contact=false
   // Without a dive input, anticipate the ridge and skim over it.
   if(!active||sy>=-.12){
    const ahead=add(h.head,level,13)
    const reach=land.height(ahead[0],ahead[2])
    const slope=clamp((max(reach,floorY)+11-h.head[1])/12,-1,1)
    dir[1]=max(dir[1],slope,(floorY+2-h.head[1])/max(.01,ds))
   }
   if(ds>0){
    const displacement=scale(unit(dir),ds),next=add(h.head,displacement)
    displacement[1]=max(displacement[1],land.height(next[0],next[2])+1.05-h.head[1])
    h.move(unit(displacement),hypot(...displacement))
   }
  }
  this.cycle(dt)
  this.carve()
 }
 // Every sword keeps its identity when it leaves the front and joins the rear.
 cycle(dt){
  if(this.contact){
   this.release+=dt*total*.36
   const count=min(floor(this.release),this.queue.length-1)
   this.release-=count
   const leaving=this.queue.splice(0,count)
   for(const i of leaving){
    const s=swords[i]
    this.returning.set(i,{from:this.pose[i].p,hit:this.splash,at:this.time,
      angle:s.phase+this.time*1.3,radius:9+s.seed*17})
   }
  }
  for(const [i,a] of this.returning){
   if(this.time-a.at<1.57)break
   this.queue.push(i);this.returning.delete(i)
  }
  if(this.mode==='river'){
   for(let j=0;j<this.queue.length;j++)
    this.ranks[this.queue[j]]=j/max(1,this.queue.length-1)
  }
 }
 arcPose(s,arc){
  const u=clamp((this.time-arc.at)/1.57)
  const tail=this.flowTarget(s,1)
  const point=v=>{
   const p=blend(arc.hit,tail.p,ease((v-.19)/.81))
   const angle=arc.angle+v*1.38
   const spread=arc.radius*sin(PI*v)**.74
   p[0]+=cos(angle)*spread;p[2]+=sin(angle)*spread
   p[1]+=sin(PI*v)*(.58*arc.radius+8)+.45
   p[1]=max(p[1],this.land.height(p[0],p[2])+1.1)
   return blend(arc.from,p,ease(v/.085))
  }
  const p=point(u)
  const d=unit(blend(unit(sub(point(min(1,u+.01)),point(max(0,u-.01)))),tail.d,ease((u-.78)/.22)))
  return {...tail,p,d,tail:4.2,flare:.82*sin(u*PI)}
 }
 carve(){
  // Keep world positions along the actual crossing, including oblique entries.
  const p=this.wake.head,holes=this.holes
  while(holes.length&&this.time-holes[0].t>7)holes.shift()
  if(p[1]<cloudFloor-8||p[1]>cloudTop+8)return
  const last=holes.at(-1)
  if(!last||hypot(...sub(p,last.p))>8){
   holes.push({p,t:this.time})
   if(holes.length>18)holes.shift()
  }
 }
 // Uniform arc-length slots. A little motion within each slot avoids a grid
 // without clamping a group of swords to the same point at the head or tail.
 lag(s,rank){
  const span=min(this.span,this.wake.distance)
  const wave=.014*sin(rank*TAU*2+this.time*1.18)*sin(rank*PI)
  const drift=(s.seed-.5)*.4/total
  return span*clamp(rank+wave+drift)
 }
 flowTarget(s,rank){
  const h=this.wake
  const stretch=this.stretch,lag=this.lag(s,rank)
  const guide=h.at(lag)
  const axis=unit(sub(h.at(max(0,lag-.75)),h.at(lag+.75)))
  const right=h.lateral(lag,axis),normal=cross(right,axis)
  const phi=s.phase+this.time*.84-lag*.085
  const spread=this.scatter*(.35+.65*ease(lag/18))*ease((this.age-launchTime)/.45)
  const r=(3.6+1.92*ease(lag/12))/(1+.49*stretch)*s.width*(1+.14*sin(lag*.17+this.time))
       +spread*(2+9*s.seed)*(1+.25*sin(phi*3))
  const [,twins,wings,guard]=this.weights
  const size=this.aperture,hand=s.phase<PI?1:-1
  let dx=r*cos(phi)*size,dy=r*sin(phi)*size
  let tx=-dy*.035+spread*.35*sin(s.phase),ty=dx*.035
  if(twins>.0001){
   const a=lag*.123-this.time*2.18
   const reach=hand*(9+3*sin(rank*PI))*size*twins
   dx+=reach*cos(a);dy+=reach*sin(a)
   tx+=reach*.082*sin(a);ty-=reach*.082*cos(a)
  }
  let p=add(add(guide,right,dx),normal,dy)
  let d=unit(add(add(axis,right,tx),normal,ty))
  if(wings>.0001){
   // Spread perpendicular to the projected trajectory. Banking a feather
   // in depth keeps the outline readable during climbs and level flight.
   const lane=floor(s.seed*11)/10
   const bank=unit(add(cross(axis,view),right,.17))
   const reach=size*wings*hand*(4+rank*(33+16*lane))
   p=add(add(p,bank,reach),view,wings*(sin(rank*PI*2+lane*2-this.time*1.4)*6+lane*5))
   d=unit(add(d,bank,-.42*wings*hand))
  }
  if(guard>.0001){
   // Six intersecting great circles revolve around a common moving centre.
   const band=floor(s.seed*6),theta=band*PI/6+this.time*.29
   const spin=band%2?1:-1,a=s.phase+spin*this.time*1.37
   const radius=(17.6+2.2*s.width)*size
   const lane=add(scale(acrossView,cos(theta)),view,sin(theta))
   const basis=add(scale(up,.946),cross(up,lane),.324)
   const center=h.at(min(h.distance,10))
   center[1]=max(center[1],this.land.height(center[0],center[2])+radius+3)
   const orb=add(add(center,lane,radius*cos(a)),basis,radius*sin(a))
   const tangent=unit(add(scale(lane,-spin*sin(a)),basis,spin*cos(a)))
   p=blend(p,orb,guard);d=unit(blend(d,tangent,guard))
  }
  const len=s.size*(.62+.34*s.seed)
  if(p[1]<105&&this.mode==='river')p[1]=max(p[1],this.land.height(p[0],p[2])+len*.87)
  return {p,d,len,roll:s.phase+this.time*.68+spread*s.phase,tail:.85+min(this.speed,58)*.031+stretch*.16}
 }
 // Rings spiral down the axis in launch order. The sequence then becomes
 // a row of equally spaced positions along the wake.
 streamPose(s,i){
  const arc=this.returning.get(i)
  if(arc)return this.arcPose(s,arc)
  const a=this.age-s.delay
  if(a<=0)return arrayPose(s,this.time,this.origin)
  const flow=this.flowTarget(s,this.ranks[i])
  if(a>=funnel)return flow
  const {p:target,d:direction,roll,len:length,tail:trail}=flow
  const base=arrayPose(s,this.time-a),u=a/funnel
  const spin=TAU*1.13*(u*u*(2-u)),az=Math.atan2(base.p[1],base.p[0])
  const theta=az+spin-.182*sin(az*5)*sin(PI*u)
  const radius=hypot(base.p[0],base.p[1])*(1-ease(u))
  const converge=ease((u-.16)/.84)
  const p=add(radial(theta,radius,base.p[2]*(1-ease(u))),blend(this.origin,target,converge))
  const tangent=unit(add(radial(theta+PI/2,radius*TAU*1.13*(4*u-3*u*u)/funnel),
    radial(theta,-s.radius*6*u*(1-u)/funnel,-cruise*(.45+u))))
  const d=unit(blend(blend(base.d,tangent,ease(a/.32)),direction,ease((u-.61)/.39)))
  return {p,d,len:mix(s.size,length,ease(u)),roll:mix(base.roll,roll,ease(u)),tail:mix(.25,trail,ease(a/.55))}
 }
 follow(aspect,dt){
  const h=this.wake,k=this.wide,dive=this.contact?1:0
  const span=min(h.distance,this.span),vertical=abs(h.dir[1])
  const long=clamp((this.span-baseSpan)/260)
  const lookBack=min(span,mix(22,span*.94,clamp(.32+1.15*k))+dive*20)
  const offset=scale(sub(h.at(lookBack),h.head),.5)
  const [,twins,wings,guard]=this.weights
  if(guard>.001)offset[1]+=guard*max(0,this.land.height(h.head[0],h.head[2])+20*this.aperture-h.head[1])
  // The camera translates on fixed world axes. Only the river pitches.
  this.viewLook=this.viewLook?blend(this.viewLook,offset,1-exp(-dt*4.9)):offset
  const aim=add(h.head,this.viewLook)
  const fov=50+this.boost*7+(17+6*vertical)*(1-(1-k)**1.8)+4*dive
  const disc=53*this.aperture+14
  const zoom=[1,.67,1.38][this.cameraStyle]
  const dist=zoom*mix(48+132*long+52*long*vertical+19*dive+this.aperture*(twins*16+wings*49),disc,guard)/min(1,aspect*.97)
  this.boomLength=this.boomLength?damp(this.boomLength,dist,3.7,dt):dist
  const tan=Math.tan(fov*PI/360)
  const frame=(point,margin)=>{
   const v=sub(point,aim)
   return dot(boom,v)+max(abs(dot(acrossView,v))/aspect,abs(dot(viewUp,v)))/(tan*margin)
  }
  let distance=max(this.boomLength,frame(h.head,.72))
  if(this.strike){
   const a=this.time-this.strike.t
   distance=max(distance,mix(distance,frame(this.strike.impact,.72),ease(a/.5)*ease((1.77-a)/1.05)))
  }
  if(k>.38){
   const tail=h.at(span)
   distance=max(distance,mix(this.boomLength,frame(tail,.89),ease((k-.38)/.35)))
  }
  const sight=add(aim,boom,distance)
  let rise=0
  for(let i=1;i<=14;i++){
   const f=i/14,q=blend(h.head,sight,f)
   const clearance=this.land.height(q[0],q[2])+min(16,1+f*24)
   rise=max(rise,(clearance-q[1])/f)
  }
  this.lift=max(rise,damp(this.lift,rise,4,dt))
  aim[1]+=this.lift
  distance=max(distance,frame(h.head,.79))
  const eye=add(aim,boom,distance)
  const extra=max(0,this.land.height(eye[0],eye[2])+10-eye[1])
  eye[1]+=extra;aim[1]+=extra
  return shot(eye,aim,fov)
 }
 step(dt,aspect){
  this.clock+=dt
  this.rain=damp(this.rain,this.storm?1:0,1.34,dt)
  const phase=this.clock%7.25
  this.flash=this.rain*ease((phase-1.72)/.07)*ease((2.19-phase)/.4)
  if(this.blast&&this.clock-this.blast.at>6)this.blast=null
  if(this.art){this.art.advance(this,dt,aspect);return}
  this.time+=dt;this.age+=dt
  if(this.strike&&this.strike.ground&&!this.strike.crater&&this.time-this.strike.t>=.71){
   const p=this.strike.impact
   this.strike.crater=this.land.carve(p,p,7,4)
  }
  this.aperture=damp(this.aperture,this.spacing,6,dt)
  if(this.strike&&this.time-this.strike.t>=1.8)this.strike=null
  if(this.mode==='river'){
   const shape=this.contact?0:this.form
   for(let j=0;j<4;j++)this.weights[j]=damp(this.weights[j],j===shape?1:0,3.9,dt)
  }
  if(this.mode==='river'||this.mode==='launch'&&this.age<launchTime){
   if(!this.trace.length||this.time-this.trace[0].t>=.046){
    this.trace.unshift({t:this.time,poses:this.pose})
    if(this.trace.length>6)this.trace.pop()
   }
  }else this.trace=[]
  if(this.mode==='idle'){
   if(!this.fixed && (this.shotAge+=dt)>=8)this.cut()
   if(this.fixed)this.shotAge=(this.shotAge+dt)%16
   this.pose=swords.map(s=>arrayPose(s,this.time,this.origin))
   this.cam=this.idleCamera(aspect)
  }else if(this.mode==='return'){
   this.regroup(aspect)
  }else{
   this.steer(dt)
   this.pose=swords.map((s,i)=>this.streamPose(s,i))
   this.gate=1-ease((this.age-2.9)/1.5)
   const follow=this.follow(aspect,dt)
   if(this.mode==='launch'){
    const a=this.age
    const orbit=shot(add(this.origin,[44+14*sin(a*.67),10,57-20*a]),add(this.origin,forward,a*9),45)
    this.cam=between(between(this.before,orbit,ease(a/1.9)),follow,ease((a-2.15)/(launchTime-2.15)))
    if(a>=launchTime)this.mode='river'
   }else this.cam=follow
  }
  if(this.strike)this.pose=this.pose.map((b,i)=>this.attackPose(swords[i],i,b))
 }
}
