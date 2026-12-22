// Measurements are computed in undistorted image units. Only the control
// coordinates are mirrored, once, to match the player's selfie preview.
export {readFingers,HandPilot,poseNames}
const poseNames={open:'展掌',four:'四指',fist:'握拳',point:'食指',two:'剑诀',three:'三指',pinch:'捏合',thumb:'拇指',other:'过渡'}
function readFingers(points,aspect=4/3,previous=''){
 if(points?.length!==21||!points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return null
 const p=points.map(({x,y,z})=>[x*aspect,y,(z||0)*aspect*.78])
 const d=(i,j)=>Math.hypot(...p[i].map((x,k)=>x-p[j][k]))
 const length=Math.max(.001,(d(0,9)+d(5,17))*.5)
 if(length<.042)return null
 // Cosine of the angle between two successive bones. A straight finger
 // scores near 1 regardless of wrist orientation or camera roll.
 const align=(a,b,c)=>{
  let n=0
  for(let k=0;k<3;k++)n+=(p[b][k]-p[a][k])*(p[c][k]-p[b][k])
  return n/Math.max(.000001,d(a,b)*d(b,c))
 }
 const thumb=align(2,3,4)>.41&&d(4,9)>.81*length&&d(4,17)>1.1*length&&d(4,5)>.43*length
 const extended=[5,9,13,17].map(i=>
  align(i,i+1,i+2)>.48&&align(i+1,i+2,i+3)>.28&&
  d(i,i+3)>.81*(d(i,i+1)+d(i+1,i+2)+d(i+2,i+3))&&d(i+3,0)>d(i+1,0)*1.06
 )
 const [index,middle,ring,pinky]=extended
 const count=extended.filter(Boolean).length
 const pinched=d(4,8)/length<(previous==='pinch'?.39:.28)&&
  (count>0||d(8,0)>length*1.12)&&d(8,5)>length*.29
 const pose=pinched?'pinch':count===4?(thumb?'open':'four'):
  count===0?(thumb?'thumb':'fist'):index&&count===1?'point':
  index&&middle&&count===2?'two':index&&middle&&ring&&!pinky?'three':'other'
 const at=i=>[1-points[i].x,points[i].y]
 const center=[0,1].map(axis=>[0,5,9,13,17].reduce((v,i)=>v+at(i)[axis]*.2,0))
 return {pose,bits:[thumb,...extended],center,tip:at(8),points}
}
const handDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const isPalm=h=>h&&(h.pose==='open'||h.pose==='four')
class HandPilot {
 constructor(right=true,gain=1){
  this.right=right;this.gain=gain
  this.reset()
 }
 reset(){
  this.tracks=[null,null];this.center=this.input=null;this.steerAt=-Infinity
  this.history=[];this.armed=null;this.nextArt=0;this.pair=false
  this.actions=new Map();this.auxAt=-Infinity;this.hands=[null,null];this.seen=-Infinity;this.lastTime=-Infinity
 }
 // Keep roles across detection-order changes, crossings, and short dropouts.
 // Handedness is only an identity hint; webcam drivers can mirror the image.
 assign(result,t,aspect){
  const list=result.silhouettes||(result.landmarks||[]).slice(0,2).map((points,i)=>{
   const h=readFingers(points,aspect)
   if(h)h.id=(result.handedness||result.handednesses)?.[i]?.[0]?.categoryName
   return h
  }).filter(Boolean)
  const old=this.tracks.map(h=>h&&t-h.time<520?h:null)
  const cost=(h,i)=>{
   const o=old[i]
   if(!o)return .32+(this.right===(i===0)?1-h.center[0]:h.center[0])*.21
   return handDistance(h.center,o.center)+(h.id&&o.id&&h.id!==o.id?.29:0)
  }
  let hands=[null,null]
  if(list.length===2){
   const [a,b]=list
   hands=cost(a,0)+cost(b,1)<=cost(b,0)+cost(a,1)?[a,b]:[b,a]
  }else if(list.length){
   const h=list[0]
   const matching=h.id?old.map(o=>o?.id===h.id):[false,false]
   const aux=matching[0]!==matching[1]?matching[1]:
    (old[0]||old[1])&&cost(h,1)<cost(h,0)
   hands[aux?1:0]=h
  }
  hands.forEach((h,i)=>{
   if(!h)return
   const prev=old[i]
   if(h.points&&prev?.pose==='pinch')Object.assign(h,readFingers(h.points,aspect,'pinch'))
   h.time=t
   this.tracks[i]=h
  })
  this.hands=hands
  return hands
 }
 // Hold commands are edge-triggered. A short label flicker must not recast.
 hold(key,condition,t,delay,callback){
  let latch=this.actions.get(key)
  if(!condition){
   if(latch&&(!latch.used||t-latch.last>150))this.actions.delete(key)
   return
  }
  if(!latch||t-latch.last>175){
   latch={start:t,last:t,used:false};this.actions.set(key,latch)
  }
  latch.last=t
  if(!latch.used&&t-latch.start>=delay){
   latch.used=true;callback()
  }
 }
 update(result,t,aspect=4/3){
  if(t-this.lastTime>370)this.reset()
  this.lastTime=t
  const [main,aux]=this.assign(result,t,aspect),events=[]
  const emit=(type,value)=>events.push({type,value})
  const tip=main?.tip,p=main?.pose,q=aux?.pose
  const pair=!!(isPalm(main)&&isPalm(aux))
  if(aux)this.auxAt=t
  if(main)this.seen=t
  const solo=!aux&&!(t-this.auxAt<320)
  const steering=p==='point'||p==='two'
  if(steering&&!this.armed){
   // Auto-centre on the first aiming position. Small offsets are filtered
   // more heavily than flicks, with no extra smoothing on top of fast turns.
   if(!this.center||t-this.steerAt>1100)this.center=tip.slice()
   const axis=(d,r)=>Math.sign(d)*Math.min(1,Math.max(0,Math.abs(d)-.008)*this.gain/r)
   const raw=[axis(tip[0]-this.center[0],.155),axis(this.center[1]-tip[1],.19)]
   const dt=Math.max(1,t-this.steerAt)
   const alpha=this.input?1-Math.exp(-dt/(handDistance(raw,this.input)>.18?11:33)):1
   this.input=raw.map((v,i)=>v*alpha+(this.input?.[i]||0)*(1-alpha))
   this.steerAt=t
  }else if(t-this.steerAt>95||pair||p==='fist'||p==='pinch')this.input=null
  this.hold('launch',steering,t,85,()=>emit('fly'))
  this.hold('double',p==='two'&&!aux,t,210,()=>emit('form',1))
  this.hold('fist',p==='fist'&&!pair,t,190,()=>emit('width',.6))
  // Secondary hand changes formation without interrupting the pointing hand.
  for(const [pose,form] of [['point',0],['two',1],['three',2],['four',3],['open',3]]){
   this.hold('form'+pose,steering&&q===pose,t,180,()=>emit('form',form))
  }
  this.hold('cast',q==='pinch'&&!pair,t,135,()=>emit('cast'))
  this.hold('boost',q==='fist'&&steering,t,155,()=>emit('boost'))
  this.hold('palm',isPalm(main)&&solo&&!this.armed&&t>=this.nextArt,t,630,()=>emit('recall'))
  if(pair){
   const gap=handDistance(main.center,aux.center)
   if(!this.pair)this.width=1
   this.width+=.47*(Math.min(1.65,Math.max(.6,.6+(gap-.17)*1.97))-this.width)
   emit('width',this.width)
   this.gap=gap
  }
  this.hold('join',pair&&this.gap<.168,t,240,()=>emit('recall'))
  this.pair=pair
  // Arm with a deliberate pinch. A quick sweep selects a cut; releasing
  // in place selects the cloud dive. Disappearance alone never casts.
  this.hold('arm',p==='pinch'&&!pair,t,165,()=>{
   if(t>=this.nextArt)this.armed={origin:main.center,start:t,last:t}
  })
  const art=id=>{
   emit('art',id);this.nextArt=t+1300;this.armed=null;this.history=[]
  }
  if(!main||!solo||pair||(!isPalm(main)&&!this.armed))this.history=[]
  if(this.armed&&(t-this.armed.last>235||t-this.armed.start>3800||pair))this.armed=null
  if(main&&t>=this.nextArt&&!pair){
   const now=main.center,a=this.armed
   if(a&&p==='pinch')a.last=t
   if(isPalm(main)&&solo&&!a){
    this.history=this.history.filter(v=>t-v.t<290)
    this.history.push({v:now,t})
   }
   const start=a?.origin||(this.history.length>=3?this.history[0].v:null)
   if(start){
    const dx=Math.abs(now[0]-start[0]),dy=now[1]-start[1]
    if(dx>(a?.15:.238)&&dx>Math.abs(dy)*1.27)art(0)
    else if(dy>(a?.18:.255)&&dy>dx*1.16)art(2)
    else if(a&&p!=='pinch'&&t-a.last>=88)art(1)
   }
  }
  if(t-this.seen>175){this.armed=null;this.input=null}
  return events
 }
}
