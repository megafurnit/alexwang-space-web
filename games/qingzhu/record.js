// Capture only the WebGL canvas and the local synth bus. DOM controls, the
// tracking preview, microphone and desktop are never part of this stream.
export {clipRecorder}
function clipRecorder(canvas,audio,button,onLock){
 const Encoder=window.MediaRecorder
 const supported=!!(canvas.captureStream&&Encoder)
 const label=button.textContent
 let session=null,notice
 function report(message){
  clearTimeout(notice)
  button.textContent=message
  notice=setTimeout(()=>{if(!session)button.textContent=label},3500)
 }
 function stop(){
  if(!session||session.rec.state==='inactive')return
  button.textContent='保存中'
  session.rec.stop()
 }
 function toggle(){
  if(session){stop();return}
  if(!supported){report('浏览器不支持录制');return}
  let stream,release,clock,done=false
  const clean=()=>{
   if(done)return
   done=true;clearInterval(clock)
   stream?.getTracks().forEach(track=>track.stop())
   release?.()
   session=null;button.classList.toggle('on',false);onLock(false)
  }
  try{
   stream=canvas.captureStream(30)
   release=audio.tap(stream)
   const choices=['video/mp4;codecs=avc1.42E033,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm']
   const mimeType=choices.find(m=>Encoder.isTypeSupported?.(m))
   const rec=new Encoder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:12000000,audioBitsPerSecond:160000})
   const data=[]
   rec.ondataavailable=e=>{if(e.data?.size)data.push(e.data)}
   rec.onerror=()=>{clean();report('录制中断')}
   rec.onstop=()=>{
    if(done)return
    clean()
    if(!data.length){report('未录到画面');return}
    const type=rec.mimeType||data[0].type||'video/webm'
    const url=URL.createObjectURL(new Blob(data,{type}))
    const link=document.createElement('a')
    link.href=url
    link.download='青竹蜂云剑-'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+(type.includes('mp4')?'.mp4':'.webm')
    document.body.appendChild(link);link.click();link.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
    report('片段已生成')
   }
   clearTimeout(notice)
   session={rec};onLock(true);button.classList.toggle('on',true)
   rec.start(1000)
   const started=performance.now()
   button.textContent='停止 0:00'
   clock=setInterval(()=>{
    const seconds=Math.floor((performance.now()-started)/1000)
    if(seconds>=180){stop();return}
    button.textContent='停止 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
   },500)
  }catch{clean();report('录制不可用')}
 }
 button.onclick=toggle
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return {toggle,get active(){return !!session}}
}
