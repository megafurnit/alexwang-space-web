// Procedural sound bank shared by the browser and the captured demonstration.
// The generator produces mono PCM. Voices are spatialised at playback.
export {soundRate,voice,SoundScore,soundEngine}
const soundRate=24000
const lengths={wind:6,chime:3.6,rush:1.42,shock:3.88,charge:3.2,crackle:.77,cut:1.42,splash:1.53}
function voice(type){
 const sr=soundRate,seconds=lengths[type],pcm=new Float32Array(Math.ceil(seconds*sr))
 let seed=78625,slow=0,bass=0,mid=0,fast=0,phase=0
 for(let i=0;i<pcm.length;i++){
  const t=i/sr,u=t/seconds
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  const n=seed/2147483648-1
  slow+=.008*(n-slow);bass+=.027*(n-bass);mid+=.14*(n-mid);fast+=.45*(n-fast)
  const hz=t*2*Math.PI,env=Math.sin(Math.PI*u),air=mid-bass,treble=n-fast
  let x=0
  switch(type){
   case 'wind':{
    const gust=.64+.17*Math.sin(hz/seconds)+.14*Math.cos(hz*4/seconds)
    x=(3*slow+.64*bass+.065*air)*gust+.05*Math.sin(hz*73)+.019*Math.sin(hz*109.5)
    break
   }
   case 'chime':{
    x=.27*Math.sin(587*hz)+.18*Math.sin(881.3*hz+.3)+.17*Math.sin(1176*hz)
    x+=.13*Math.sin(1756*hz)*Math.exp(-t*3)+.095*Math.sin(2803*hz)*Math.exp(-t*6)
    x=x*Math.exp(-1.65*t)+treble*.33*Math.exp(-36*t)
    break
   }
   case 'rush':
   case 'cut':{
    const hit=type==='cut',a=Math.exp(-Math.abs(t-.47)*(hit?9:5))
    phase+=6.283185*(195+490*(1-u)**4+18*Math.sin(7*t))/sr
    x=(air*1.13+fast*.21+bass*1.98+slow*3.2+.18*Math.sin(phase))*a
    if(hit)x+=.39*Math.sin(hz*1411)*Math.exp(-11*Math.abs(t-.48))+.63*slow*env
    break
   }
   case 'shock':{
    const rumble=1+.35*Math.sin(6.1*t)+.16*Math.sin(19.7*t)
    phase+=6.283185*(42+96*Math.exp(-16*t))/sr
    x=(5.7*slow+1.45*bass+.43*Math.sin(phase)*Math.exp(-t*1.8))*rumble*Math.exp(-1.31*t)
    x+=.64*fast*Math.exp(-22*t)+.77*air*Math.exp(-6.4*t)
    x+=2.05*slow*Math.exp(-3.8*Math.abs(t-.63))+.28*air*Math.exp(-7*Math.abs(t-.85))
    break
   }
   case 'crackle':{
    const spark=(Math.sin(46*t)+Math.cos(115*t))*.5
    x=(.63*fast+.61*treble+1.87*bass)*(.18+spark*spark)*Math.exp(-t*6.5)
    break
   }
   case 'splash':
    x=(.71*air+1.08*bass+.22*fast)*Math.exp(-t*2.6)+.2*air*Math.sin(12*t)*env
    break
   case 'charge':{
    const rise=Math.min(1,t*.46)
    phase+=6.283185*(92+58*rise*rise)/sr
    x=(.41*Math.sin(phase)+.22*Math.sin(phase*1.502)+.09*Math.sin(phase*4.02)+slow*2.5+.47*air)*env
    x+=.14*Math.sin(880*hz)*Math.exp(-Math.abs(t-1.04)*3.1)
   }
  }
  const start=type==='shock'?.001:type==='chime'?.003:.018
  const edge=Math.min(1,t/start,(seconds-t)/.055)
  const echo=type==='wind'?0:(i>2531?pcm[i-2531]*.24:0)+(i>4561?pcm[i-4561]*.19:0)
  pcm[i]=Math.tanh(x+echo)*edge
 }
 return pcm
}
class SoundScore{
 constructor(){this.last='';this.form=0;this.sparkAt=2;this.nextWhoosh=0}
 step(s,light,play){
  const now=s.clock,mode=s.mode,a=s.art
  if(s.flash>.36&&this.lastFlash<=.36&&light)play('shock',.36,-.37)
  this.lastFlash=s.flash
  if(s.boost>.24&&this.boost<=.24)play('cut',.76)
  this.boost=s.boost
  if(this.last!==mode){
   if(mode==='launch'){play('chime',.68);play('charge',.53);this.wave=-1}
   if(mode==='return'){play('rush',.65);play('chime',.58)}
   if(mode==='idle'&&this.last)play('chime',.51)
  }
  if(a&&a!==this.art){play('charge',.78);play('chime',.69,-.2);this.cut=this.impact=false}
  if(a&&!this.cut&&a.t>=a.hit-.49){this.cut=true;play('cut',.99,a.style===0?.32:-.2)}
  if(a&&!this.impact&&a.t>=a.hit){
   this.impact=true;play('shock',1);play('crackle',.71,.24);play('splash',.59,-.41)
  }
  if(s.strike&&s.strike!==this.bolt){play('rush',.73);this.hit=false}
  if(s.strike&&!this.hit&&s.time-s.strike.t>.62){this.hit=true;play('shock',.72);play('crackle',.63)}
  if(mode==='launch'&&this.wave<4&&s.age>(this.wave+1)*.66){
   this.wave++;play('rush',.52,(this.wave%2?1:-1)*.47)
  }
  if(mode==='river'){
   if(s.form!==this.form){play('chime',.35);play('rush',.55)}
   if(s.contact&&!this.contact){play('shock',.48);play('splash',.84)}
   if(s.scatter>.44&&now>this.nextWhoosh){play('rush',.38,s.input[0]*.56);this.nextWhoosh=now+1}
  }
  if(now>this.sparkAt&&light>0){
   this.sparkAt=now+1.53+Math.abs(Math.sin(now))*2
   play('crackle',light*(a?.17:.098),Math.sin(now)*.63)
  }
  this.last=mode;this.art=a;this.bolt=s.strike;this.form=s.form;this.contact=s.contact
  return (mode==='river'?.17+s.speed*.004:mode==='giant'?.3:.14)+s.rain*.23
 }
}
function soundEngine(){
 const score=new SoundScore(),buffers=new Map()
 let context,master,limiter,wind,level=2,disabled=false
 const volume=()=>[0,.21,.55][level]
 function play(name,gain,pan=0,loop=false){
  if(!context||(!level&&!loop))return
  let data=buffers.get(name)
  if(!data){
   const samples=voice(name)
   data=context.createBuffer(1,samples.length,soundRate)
   data.getChannelData(0).set(samples);buffers.set(name,data)
  }
  const node=context.createBufferSource(),amp=context.createGain()
  amp.gain.value=gain;node.buffer=data;node.loop=loop
  node.connect(amp)
  if(context.createStereoPanner){
   const stereo=context.createStereoPanner()
   stereo.pan.value=pan;amp.connect(stereo);stereo.connect(master)
  }else amp.connect(master)
  node.start()
  return amp
 }
 function unlock(){
  if(disabled||!level)return
  try{
   if(!context){
    const Audio=window.AudioContext||window.webkitAudioContext
    if(!Audio){disabled=true;return}
    context=new Audio()
    master=context.createGain();master.gain.value=volume()
    limiter=context.createDynamicsCompressor()
    limiter.threshold.value=-12;limiter.ratio.value=5;limiter.release.value=.21
    master.connect(limiter);limiter.connect(context.destination)
    wind=play('wind',.14,0,true)
    play('chime',.28)
   }
   if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{disabled=true}
 }
 function toggle(){
  level=(level+1)%3
  if(level)unlock()
  if(master)master.gain.setTargetAtTime(volume(),context.currentTime,.037)
  return disabled?'不可用':['关','轻','开'][level]
 }
 function suspend(paused){
  if(!context)return
  if(paused)context.suspend().catch(()=>{})
  else if(level)context.resume().catch(()=>{})
 }
 function step(s,light){
  if(!wind||disabled)return
  const gain=score.step(s,light,play)
  wind.gain.setTargetAtTime(gain,context.currentTime,.22)
 }
 function tap(stream){
  unlock()
  if(!limiter||!context.createMediaStreamDestination||disabled)return
  const dest=context.createMediaStreamDestination()
  limiter.connect(dest)
  for(const track of dest.stream.getAudioTracks())stream.addTrack(track)
  return ()=>limiter.disconnect(dest)
 }
 return {unlock,toggle,suspend,step,tap}
}
