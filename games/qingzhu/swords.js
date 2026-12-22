import {clipRecorder} from './record.js'
import {artNames,invokeArt,finishArt} from './arts.js'
import {soundEngine} from './sound.js'
import {Director} from './director.js'
import {handInput} from './hand.js'
import {Land,cloudFloor,cloudTop} from './land.js'
import {forms,Flight,titles,total,clamp,min,max,floor} from './flight.js'
import {renderer,readBlade} from './render.js'
const $=s=>document.querySelector(s)
const canvas=$('canvas'),nav=[...document.querySelectorAll('nav button')],sim=new Flight()
const audio=soundEngine(),director=new Director()
const skills=[$('#sweep'),$('#pierce'),$('#cleave')]
const keys=new Set(),stick=$('#stick'),stats=$('#stats')
const palm=handInput($,gestureCommand,()=>{
 takeControl()
 if(paused&&!help)pause()
},()=>!paused&&!director.active&&!document.hidden&&!help&&pointer===null&&!keys.size)
function gestureCommand(kind,value){
 if(paused||help||director.active||pointer||keys.size)return
 if(sim.art||sim.pendingArt!=null)return
 if(kind==='art'){
  invokeArt(sim,value)
  return (sim.pendingArt!=null?'已预约 · ':'')+artNames[value]
 }
 if(kind==='recall'){
  if(sim.mode!=='return'&&sim.mode!=='idle'){
   sim.recall(false);return '万剑归阵'
  }
 }else if(kind==='width'){
  sim.adjust(value-sim.spacing)
 }else if(kind==='cast'){
  return sim.cast()?'引雷 · 剑落':'暂不可引雷，请稍后再捏合'
 }else if(kind==='boost'&&sim.mode==='river'){
  sim.dash();return '疾冲'
 }else if(kind==='form'&&sim.mode!=='return'){
  sim.setForm(value);return forms[value]
 }else if(kind==='fly'&&sim.mode==='idle'){
  sim.setForm(0);return '齐发 · 螺旋汇流'
 }
}
const moves=['KeyW','KeyA','KeyD','KeyS','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
let quality=0,budget=2304000,slow=0,fast=0,filmRate=1,help=false,resumeHelp=false
let light=2,paused=false,dirty=true,pointer=null,drag=[0,0],last=0,frames=0,stamp=0
const clips=clipRecorder(canvas,audio,$('#record'),locked=>{
 document.body.classList.toggle('recording',locked)
 $('#quality').disabled=locked
 if(!locked)resize()
})
function resize(){
 if(clips.active)return
 const scale=min(devicePixelRatio,Math.sqrt([budget,3686400,921600][quality]/(innerWidth*innerHeight)))
 canvas.width=max(2,2*floor(innerWidth*scale/2));canvas.height=max(2,2*floor(innerHeight*scale/2))
 dirty=true
}
function tune(fps){
 if(quality||clips.active||document.hidden||paused)return
 slow=fps<38?slow+1:0;fast=fps>=56?fast+1:0
 if(slow>=3&&budget>864000){budget=max(864000,budget*.75);slow=0;resize()}
 if(fast>=10&&budget<2304000){budget=min(2304000,budget*1.16);fast=0;resize()}
}
function setQuality(){
 if(clips.active)return
 quality=(quality+1)%3
 $('#quality').textContent=['自动画质','高清','流畅'][quality]
 resize()
}
function weather(){
 takeControl();sim.storm=!sim.storm;dirty=true
}
function timing(){
 filmRate=filmRate===1?.35:1
 $('#tempo').textContent=filmRate===1?'常速':'慢镜'
}
function boost(){
 takeControl()
 if(paused)pause()
 sim.dash()
}
function instructions(){
 help=!help;$('#keys').hidden=!help
 if(help){
  resumeHelp=!paused
  if(resumeHelp)pause()
 }else if(resumeHelp&&paused)pause()
}
function pause(){
 reset();palm.reset()
 paused=!paused;audio.suspend(paused);$('#pause').textContent=paused?'继续':'暂停'
}
function clean(){
 document.body.classList.toggle('clean')
}
function takeControl(){
 if(director.active){
  director.stop(sim);document.body.classList.toggle('demo',false)
  $('#auto').textContent='自动演示'
 }
}
function toggleDemo(){
 if(director.active){takeControl();return}
 if(paused)pause()
 reset();palm.stop();director.start(sim)
 document.body.classList.toggle('demo',true)
 $('#auto').textContent='结束演示'
}
function art(i){
 takeControl()
 if(paused)pause()
 invokeArt(sim,i)
}
function sound(){
 $('#sound').textContent='音效 · '+audio.toggle()
 if(paused)audio.suspend(true)
}
function lens(){
 takeControl()
 if(sim.art)return
 if(sim.mode==='idle'){sim.fixed=false;sim.cut((sim.index+1)%5)}
 else sim.cameraStyle=(sim.cameraStyle+1)%3
 dirty=true
}
function full(){
 if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})
 else document.documentElement?.requestFullscreen?.().catch(()=>{})
}
function steer(){
 takeControl()
 if(sim.art)return
 if(paused)pause()
 sim.launch()
}
function command(){
 takeControl()
 if(paused)pause()
 sim.cast()
}
function resizeArray(delta){
 takeControl()
 sim.adjust(delta);dirty=true
}
function choose(i){
 takeControl()
 sim.pendingArt=null
 if(sim.art)finishArt(sim)
 if(paused)pause()
 if(i===1||i>=3)sim.setForm(i===1?0:i-2)
 else {reset();sim.recall(i===2)}
}
function reset(){
 keys.clear();pointer=null;drag=[0,0];last=0;stick.hidden=true
}
nav.forEach((b,i)=>b.onclick=()=>choose(i))
skills.forEach((b,i)=>b.onclick=()=>art(i))
$('#auto').onclick=toggleDemo
$('#sound').onclick=sound
$('#lens').onclick=lens
$('#full').onclick=full
$('#quality').onclick=setQuality
$('#tempo').onclick=timing
$('#weather').onclick=weather
$('#boost').onclick=boost
$('#help').onclick=instructions
$('#dismiss').onclick=instructions
$('#keys').onclick=e=>{if(e.target===$('#keys'))instructions()}
window.addEventListener('pointerdown',e=>{if(!paused&&e.target!==$('#sound'))audio.unlock()},{capture:true})
// A game embedded on the homepage may be fully offscreen in a visible tab.
let offscreen=false
document.addEventListener('visibilitychange',()=>audio.suspend(paused||offscreen||document.hidden))
if(window.self!==window.top&&typeof IntersectionObserver==='function'){
 const viewport=new IntersectionObserver(([entry])=>{
  offscreen=!entry.isIntersecting
  if(offscreen){reset();palm.stop();if(clips.active)clips.toggle()}
  audio.suspend(paused||offscreen||document.hidden)
 })
 viewport.observe(canvas)
}
$('#cast').onclick=command
$('#smaller').onclick=()=>resizeArray(-.15)
$('#larger').onclick=()=>resizeArray(.15)
canvas.oncontextmenu=e=>{e.preventDefault();command()}
canvas.onwheel=e=>{
 if(e.ctrlKey||!e.deltaY)return
 e.preventDefault()
 resizeArray(-Math.sign(e.deltaY)*.1)
}
$('#pause').onclick=pause
$('#world').onclick=()=>{
 if(sim.mode!=='idle')return
 takeControl();sim.blast=null;sim.strike=null
 sim.land=new Land(Math.floor(Math.random()*2147483647));sim.origin=[0,0,0];sim.step(0,canvas.width/canvas.height);dirty=true
}
$('#bolt').onclick=()=>{light=(light+1)%3;$('#bolt').textContent='雷光 · '+['关','柔','强'][light];dirty=true}
$('#clean').onclick=clean
window.addEventListener('keydown',e=>{
 const k=e.code
 if(e.target?.type==='range'&&k.startsWith('Arrow'))return
 if(k==='Space'||k.startsWith('Arrow'))e.preventDefault()
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
 if(k!=='KeyM'&&!paused)audio.unlock()
 if(k==='Slash'||help&&(k==='Escape'||k==='Space')){instructions();return}
 if(help)return
 if(k==='Escape'){
  if(document.body.classList.contains('clean'))clean()
  else {takeControl();sim.pendingArt=null;finishArt(sim)}
 }
 else if(k==='KeyG')$('#hand').onclick()
 else if(k==='KeyH')clean()
 else if(k==='KeyT')toggleDemo()
 else if(k==='KeyL')clips.toggle()
 else if(k==='KeyV')setQuality()
 else if(k==='KeyN')weather()
 else if(k==='KeyZ')timing()
 else if(k==='KeyX')boost()
 else if(k==='KeyC')lens()
 else if(k==='KeyM')sound()
 else if(k==='KeyF')full()
 else if(/^Digit[789]$/.test(k))art(Number(k.at(-1))-7)
 else if(k==='Space')pause()
 else if(k==='KeyR')command()
 else if(k==='KeyQ'||k==='KeyE'){
  const form=(sim.form+(k==='KeyE'?1:3))%4
  choose(form?form+2:1)
 }
 else if(k==='Minus'||k==='Equal')resizeArray(k==='Equal'?.15:-.15)
 else if(/^Digit[123456]$/.test(k))choose(Number(k.at(-1))-1)
 else if(moves.includes(k)){
  steer();keys.add(k)
 }
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',reset)
document.addEventListener('visibilitychange',reset)
// When the pointer travels outside the stick, its centre follows it. A flick
// back therefore reverses promptly even after a long drag on a large screen.
canvas.onpointerdown=e=>{
 if(pointer||e.button!==0||sim.art)return
 steer()
 pointer={x:e.clientX,y:e.clientY,id:e.pointerId,r:min(e.pointerType==='mouse'?78:61,innerWidth*.18,innerHeight*.17)}
 canvas.setPointerCapture(e.pointerId);canvas.onpointermove(e)
}
canvas.onpointermove=e=>{
 const p=pointer
 if(!p||e.pointerId!==p.id)return
 const dx=e.clientX-p.x,dy=e.clientY-p.y
 const size=Math.hypot(dx,dy),k=p.r/max(size,p.r)
 p.x+=dx*(1-k);p.y+=dy*(1-k)
 const axis=v=>Math.sign(v)*clamp((Math.abs(v)-.045)/.91)
 drag=[axis(dx*k/p.r),axis(-dy*k/p.r)]
 stick.hidden=false
 stick.style.cssText='left:'+p.x+'px;top:'+p.y+'px;width:'+2*p.r+'px;height:'+2*p.r+'px'
 stick.firstElementChild.style.transform='translate('+dx*k+'px,'+dy*k+'px)'
}
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
 if(e.pointerId===pointer?.id){pointer=null;drag=[0,0];stick.hidden=true}
}
canvas.ondblclick=()=>{if(document.body.classList.contains('clean'))clean()}
function label(selector,value){
 const node=$(selector)
 if(node.textContent!==value)node.textContent=value
}
function hud(){
 const state=sim.mode
 skills.forEach((b,i)=>b.classList.toggle('on',i===sim.art?.style||sim.pendingArt===i))
 label('#lens',state==='idle'?'换镜头':['跟拍','近景','远景'][sim.cameraStyle])
 $('#auto').classList.toggle('on',director.active)
 const current=sim.form===0?1:sim.form+2
 const index=state==='idle'?(sim.fixed?2:0):state==='return'?(sim.queued?current:sim.nextClose?2:0):current
 nav.forEach((b,i)=>b.classList.toggle('on',i===index&&!sim.art))
 const [x,y,z]=sim.wake.head
 const moving=state==='river'
 $('#world').hidden=state!=='idle'
 label('#weather',sim.storm?'雷雨':'云霞')
 $('#boost').hidden=!moving
 $('#boost').classList.toggle('on',moving&&sim.boost>.01)
 const spell=$('#cast')
 spell.disabled=!!sim.art||!!sim.strike||state==='launch'||state==='return'
 spell.classList.toggle('on',!!sim.strike)
 label('#spacing',Math.round(sim.spacing*100)+'%')
 $('#widthCtl').hidden=state!=='river'
 const action=sim.contact?'触地回流':y>=cloudFloor&&y<=cloudTop?'穿云':sim.climb>1?'冲霄':sim.climb<-.8?'俯冲':sim.scatter>.46?'回旋':sim.held?'疾行':'徐行'
 const title=sim.art?'巨剑术 · '+artNames[sim.art.style]:sim.strike?'引雷 · 剑落':state==='launch'?'齐发 · 螺旋汇流':moving?forms[sim.form]+' · '+action:state==='return'?'前方结阵':'万剑阵 · '+titles[sim.index]
 if($('small').textContent!==title)$('small').textContent=title
 stats.hidden=!moving
 if(moving){
  const above=Math.max(0,Math.round(y-sim.land.height(x,z)))
  const v=sim.contact?0:Math.round(sim.speed)
  const info=sim.land.region(x,z)+'　/　离地 '+above+' m　/　'+(sim.contact?sim.returning.size+' 剑回流':v+' m/s')
  if(stats.textContent!==info)stats.textContent=info
 }
 const tip=director.active?'T 结束演示　·　H 净屏　·　空格暂停':sim.art?(sim.pendingArt!=null?'下一式　'+artNames[sim.pendingArt]:'巨剑自动出招　·　可预约下一式　·　Esc 结束'):state==='idle'?'点击出阵　·　Q / E 切阵　·　右键引雷　·　空格暂停':
  state==='launch'?'外圈先行，汇流后即可操控':state==='return'?'沿当前航向逐剑结阵':
  innerWidth<700?'沿拖动方向飞行　·　松开减速':
  '拖动或 WASD 飞行　·　Q / E 切阵　·　滚轮收放　·　右键引雷　·　H 净屏'
 if($('p').textContent!==tip)$('p').textContent=tip
}
async function main(){
 const gl=canvas.getContext('webgl2',{antialias:false,alpha:false})
 if(!gl)throw Error('请使用支持 WebGL 2 的浏览器并开启硬件加速')
 const draw=renderer(gl,await Promise.all(['Hero','Swarm'].map(readBlade)))
 resize();window.addEventListener('resize',resize)
 canvas.onwebglcontextlost=()=>{$('#message').textContent='渲染中断，请刷新页面'}
 $('#message').textContent=''
 if(new URLSearchParams(window.location?.search).get('demo')==='1')toggleDemo()
 function frame(now){
  if(offscreen){last=0;stamp=now;frames=0;requestAnimationFrame(frame);return}
  const dt=last?min(.08,(now-last)/1000)*filmRate:0
  last=now
  if(!paused||dirty){
   const key=(a,b)=>+(keys.has(a)||keys.has(b))
   if(!paused)palm.tick(now)
   const hand=pointer===null&&!keys.size&&sim.mode!=='return'&&palm.input
   if(!director.active){
   sim.handActive=!!hand
   sim.held=pointer!==null||keys.size!==0||!!hand
   sim.input=hand||[clamp(drag[0]+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),-1,1),
    clamp(drag[1]+key('KeyW','ArrowUp')-key('KeyS','ArrowDown'),-1,1)]
   }
   if(!paused){
    director.step(sim,dt);sim.step(dt,canvas.width/canvas.height);audio.step(sim,light)
   }
   draw(sim,light,canvas.width,canvas.height);hud();dirty=false
   frames++
   if(now-stamp>750){
    $('output').textContent=total.toLocaleString('en-US')+' 剑　·　'+Math.round(1000*frames/(now-stamp))+' FPS'
    tune(1000*frames/(now-stamp));stamp=now;frames=0
   }
  }else{stamp=now;frames=0}
  requestAnimationFrame(frame)
 }
 stamp=performance.now();frame(stamp)
}
main().catch(e=>{$('#message').textContent=e.message;console.error(e)})
