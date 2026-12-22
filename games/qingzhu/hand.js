import {SilhouetteHands} from './hand-offline.js'
import {HandPilot,poseNames} from './hand-gesture.js'
import {loadHandModel} from './hand-model.js'
// The legacy tracker remains an explicit single-palm fallback without downloads.
export {PalmTracker,handInput}
const viewW=128,viewH=96,midX=viewW/2,midY=viewH/2
class PalmTracker{
 constructor(bg){
  this.bg=bg
  this.x=midX;this.y=midY;this.acquire=0;this.miss=0
  this.sums=new Float32Array((viewW+1)*(viewH+1))
 }
 // Mean colour and foreground fraction inside the target.
 sample(rgb,cx,cy){
  const mean=[0,0,0];let n=0
  for(let y=cy-4;y<=cy+4;y++)for(let x=cx-4;x<=cx+4;x++){
   const k=(y*viewW+x)*4
   if(this.difference(rgb,k)<32)continue
   for(let c=0;c<3;c++)mean[c]+=rgb[k+c]
   n++
  }
  return n>=53?mean.map(v=>v/n):null
 }
 difference(rgb,k){
  return Math.abs(rgb[k]-this.bg[k])+Math.abs(rgb[k+1]-this.bg[k+1])+Math.abs(rgb[k+2]-this.bg[k+2])
 }
 update(rgb){
  if(!this.tint){
   const color=this.sample(rgb,midX,midY)
   this.acquire=color?this.acquire+1:0
   if(this.acquire<7)return null
   this.tint=color
   this.x=midX;this.y=midY
  }
  // Integral image of pixels that agree with both colour and background change.
  const [r,g,b]=this.tint,table=this.sums,pitch=viewW+1
  for(let y=0;y<viewH;y++){
   let row=0
   for(let x=0;x<viewW;x++){
    const k=(y*viewW+x)*4
    const l=rgb[k+1]-g
    const chroma=Math.abs(rgb[k]-r-l)+Math.abs(rgb[k+2]-b-l)
    if(chroma<47&&Math.abs(l)<81&&this.difference(rgb,k)>32)
     row+=1-chroma*.009-Math.abs(l)*.003
    const id=(y+1)*pitch+x+1
    table[id]=table[id-pitch]+row
   }
  }
  let score=0,X=0,Y=0
  for(let y=7;y<viewH-7;y++)for(let x=7;x<viewW-7;x++){
   const i=(y-6)*pitch+x-6,j=i+13*pitch
   const sum=table[j+13]-table[j]-table[i+13]+table[i]
   const d2=(x-this.x)**2+(y-this.y)**2
   const v=sum/(1+d2/(1300+this.miss*250))
   if(v>score){score=v;X=x;Y=y}
  }
  if(score<52){
   if(++this.miss>=6){this.tint=null;this.acquire=0;this.miss=0;return null}
  }else{
   this.miss=0
   // Large palms create a plateau of equally good patches. Centre on the
   // nearby foreground to avoid sticking to an edge when the hand reverses.
   let sx=0,sy=0,mass=0
   for(let y=Math.max(0,Y-15);y<=Math.min(viewH-1,Y+15);y++)
    for(let x=Math.max(0,X-15);x<=Math.min(viewW-1,X+15);x++){
     const k=y*pitch+x
     const v=table[k+pitch+1]-table[k+pitch]-table[k+1]+table[k]
     sx+=x*v;sy+=y*v;mass+=v
    }
   this.x+=.68*(sx/mass-this.x);this.y+=.68*(sy/mass-this.y)
  }
  const axis=(v,r)=>Math.sign(v)*Math.min(1,Math.max(0,(Math.abs(v)-5)/r))
  return [axis(this.x-midX,25),axis(midY-this.y,19)]
 }
}

const handEdges=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
const handTones=['#60ffdc','#ffc76b']
function handInput(select,act,prepare,allowed){
 const button=select('#hand'),panel=select('#tracking'),screen=select('#scope')
 const label=select('#handStatus'),retry=select('#calibrate'),enable=select('#startHand')
 const fallback=select('#basicHand'),again=select('#retryHand'),swap=select('#swapHand')
 const controls=select('#handControls'),readout=select('#handNames'),speed=select('#handGain')
 const offline=select('#offlineHand'),rate=select('#handRate')
 let rateStart=0,frames=0
 const pilot=new HandPilot(true,1.1)
 let token=0,stream,feed,ctx,tracker,start=0,previous=-1,arming=false
 let controller,detector,basic=false,silhouette=false,busy=false,lastFrame=-1,lastResult=0,lastInput=-1,notice='',until=0
 const state={input:null,stop,tick,reset:resetMotion}
 function resetMotion(){
  pilot.reset();state.input=null;lastResult=0;lastInput=performance.now()
  if(basic||silhouette){tracker=null;start=0;label.textContent='移开双手，保持背景静止约 2 秒'}
 }
 function stop(message=''){
  token++;controller?.abort();controller=null
  stream?.getTracks().forEach(track=>track.stop())
  if(feed)feed.srcObject=null
  detector?.close();detector=null
  rate.textContent='';frames=0;rateStart=0
  feed=stream=tracker=null;busy=false;basic=false;silhouette=false;lastFrame=-1;previous=-1
  resetMotion();until=0
  panel.hidden=!message;screen.hidden=retry.hidden=enable.hidden=controls.hidden=readout.hidden=true
  offline.hidden=fallback.hidden=again.hidden=!message;swap.hidden=true
  label.textContent=message
  button.textContent='双手御剑';button.classList.toggle('on',false)
 }
 function calibrate(){
  resetMotion();start=0;arming=true
  label.textContent=basic||silhouette?'移开双手，保持背景静止约 2 秒':'伸出食指，将当前位置设为直飞'
 }
 speed.oninput=()=>{
  pilot.gain=Number(speed.value)/100
  select('#gainValue').textContent=speed.value+'%'
 }
 swap.onclick=()=>{
  pilot.right=!pilot.right;calibrate()
  swap.textContent=pilot.right?'主手在右 ⇄':'主手在左 ⇄'
 }
 async function setup(){
  stop()
  const id=token
  panel.hidden=false;offline.hidden=fallback.hidden=false
  button.textContent='关手势';button.classList.toggle('on',true)
  if(!navigator.mediaDevices?.getUserMedia){stop('摄像头不可用，请用 Chrome 打开本地游戏');return}
  controller=new AbortController()
  try{
   const model=await loadHandModel(controller.signal,msg=>{if(id===token)label.textContent=msg})
   if(id!==token){model.close();return}
   detector=model;enable.hidden=false
   label.textContent='双手识别就绪 · '+(detector.background?'独立线程':'兼容模式')
  }catch(e){
   if(id===token)stop(e.message||'手势模型加载失败')
  }
 }
 async function startCamera(legacy){
  if(legacy){stop();panel.hidden=false;silhouette=legacy==='outline';basic=!silhouette}
  if(!legacy&&!detector)return
  const id=token
  button.textContent='关手势';button.classList.toggle('on',true)
  offline.hidden=fallback.hidden=enable.hidden=again.hidden=true
  label.textContent='等待摄像头授权 · 仅在本机处理'
  try{
   const src=await navigator.mediaDevices.getUserMedia({
    video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:60,max:60},facingMode:'user'},audio:false
   })
   if(id!==token){src.getTracks().forEach(track=>track.stop());return}
   stream=src
   feed=document.createElement('video');feed.muted=true;feed.playsInline=true
   stream.getVideoTracks()[0].onended=()=>{if(id===token)stop('摄像头已断开')}
   feed.srcObject=stream
   await feed.play()
   if(id!==token)return
   prepare()
   screen.width=basic?viewW:silhouette?256:416
   screen.height=basic?viewH:Math.round(screen.width*(feed.videoHeight||480)/(feed.videoWidth||640))
   screen.hidden=retry.hidden=false
   controls.hidden=readout.hidden=swap.hidden=basic
   readout.textContent=''
   ctx=screen.getContext('2d',{willReadFrequently:!!legacy})
   calibrate()
  }catch(e){
   if(id===token)stop(e.name==='NotAllowedError'?'摄像头权限被阻止，请在地址栏允许摄像头':'摄像头不可用，请检查设备占用')
  }
 }
 function showRate(now){
  if(!rateStart)rateStart=now
  else if(now-rateStart>=1000){
   rate.textContent=Math.round(1000*frames/(now-rateStart))+' Hz'
   rateStart=now;frames=0
  }
  frames++
 }
 function preview(){
  ctx.setTransform(-1,0,0,1,screen.width,0)
  ctx.drawImage(feed,0,0,screen.width,screen.height)
  ctx.resetTransform()
 }
 function ring(x,y,r,color){
  ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke()
 }
 function basicFrame(now){
  showRate(now);preview()
  const frame=ctx.getImageData(0,0,viewW,viewH).data
  if(!start)start=now
  if(!tracker){
   if(now-start<1700)return
   tracker=new PalmTracker(frame)
  }
  state.input=tracker.update(frame)
  ring(midX,midY,8,'#ffdc87')
  if(state.input){
   ring(tracker.x,tracker.y,6,'#4fffd4')
   label.textContent='基础单掌 · 移动手掌控制方向'
   if(arming){arming=false;act('fly')}
  }else label.textContent='基础单掌 · 手掌盖住金圈'
 }
 function paintHands(){
  const W=screen.width,H=screen.height
  if(pilot.center)ring(pilot.center[0]*W,pilot.center[1]*H,9,'#fff8')
  let names=[]
  pilot.hands.forEach((hand,i)=>{
   if(!hand)return
   if(hand.tips){
    ring(hand.center[0]*W,hand.center[1]*H,hand.radius*W,handTones[i])
    for(const [x,y] of hand.tips)ring(x*W,y*H,4,handTones[i])
    names.push((i?'金 · ':'青 · ')+hand.tips.length+' 指')
    return
   }
   const coords=hand.points.map(p=>[(1-p.x)*W,p.y*H])
   ctx.strokeStyle=handTones[i];ctx.lineWidth=2.5
   for(const line of handEdges){
    ctx.beginPath()
    line.forEach((id,k)=>k?ctx.lineTo(...coords[id]):ctx.moveTo(...coords[id]))
    ctx.stroke()
   }
   coords.forEach(([x,y],j)=>{
    const tip=j>0&&j%4===0
    ctx.fillStyle=tip&&hand.bits[j/4-1]?'white':handTones[i]
    ctx.beginPath();ctx.arc(x,y,tip?4.8:2.9,0,Math.PI*2);ctx.fill()
   })
   if(hand.pose==='pinch')ring(...coords[4],12,'white')
   if(!i&&pilot.input)ring(...coords[8],11,'#fff')
   const fingers=['拇','食','中','环','小'].filter((_,j)=>hand.bits[j]).join('')
   names.push((i?'金 · ':'青 · ')+(hand.pose==='other'&&fingers?fingers+'指':poseNames[hand.pose]))
  })
  readout.textContent=names.join('　')||'等待双手或单手入镜'
 }
 async function infer(now){
  const id=token,source=feed
  busy=true
  try{
   let result
   if(silhouette){
    preview()
    const frame=ctx.getImageData(0,0,screen.width,screen.height).data
    if(!start)start=now
    if(now-start<1700)return
    if(!tracker)tracker=new SilhouetteHands(frame,screen.width,screen.height)
    result=tracker.read(frame)
   }else result=await detector.detect(source,Math.max(2,now))
   if(id!==token)return
   const arrived=performance.now()
   if(!allowed()||now<lastInput||arrived-now>250){state.input=null;return}
   showRate(now)
   const events=pilot.update(result,now,screen.width/screen.height)
   lastResult=arrived;state.input=pilot.input
   for(const event of events){
    const msg=act(event.type,event.value)
    if(msg){notice=msg;until=arrived+820}
   }
   if(!silhouette)preview()
   paintHands()
   const hint=pilot.armed?'巨剑凝聚 · 横挥、下挥或松开':
    pilot.pair?'双掌调阵幅 · 靠拢归阵':
    pilot.input?'食指御剑 · 白圈直飞':
    '主手伸食指御剑，副手切阵'
   label.textContent=arrived<until?notice:silhouette?'离线轮廓 · 指尖向上分开，不支持捏合':hint
  }catch(error){
   if(id===token){console.warn(error);stop('识别中断，请重试或切换基础模式')}
  }finally{if(id===token)busy=false}
 }
 function tick(now){
  if(!feed||feed.readyState<2||screen.hidden)return
  if(!basic&&now-lastResult>185)state.input=null
  if(!allowed()){state.input=null;return}
  if(busy||now-previous<(basic?40:detector?.background?15:32))return
  if(!basic&&feed.currentTime===lastFrame)return
  previous=now;lastFrame=feed.currentTime
  if(basic)basicFrame(now)
  else void infer(now)
 }
 button.onclick=()=>panel.hidden?setup():stop()
 retry.onclick=calibrate;select('#stopHand').onclick=()=>stop()
 enable.onclick=()=>startCamera(false);fallback.onclick=()=>startCamera(true)
 offline.onclick=()=>startCamera('outline')
 again.onclick=setup
 window.addEventListener('pagehide',()=>stop())
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return state
}
