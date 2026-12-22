// MediaPipe Tasks Vision, pinned to a matching JS / loader / SIMD binary set.
// No camera data is needed to initialise or test the detector.
export {loadHandModel}
const handRuntime='0.10.14'
const handModelHash='fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
const handMemory=new Map()
function handAssetUrls(file){
 if(file==='hand_landmarker.task')return [
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  'https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task'
 ]
 return ['https://cdn.jsdelivr.net/npm/','https://unpkg.com/','https://fastly.jsdelivr.net/npm/']
  .map(host=>host+'@mediapipe/tasks-vision@'+handRuntime+'/'+file)
}
async function handStore(){
 if(!globalThis.indexedDB)return null
 return new Promise(resolve=>{
  const request=indexedDB.open('qingzhu-hand-assets',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('binary')
  request.onsuccess=()=>resolve(request.result)
  request.onerror=request.onblocked=()=>resolve(null)
 })
}
function cachedHandBytes(db,key,bytes){
 if(!db)return Promise.resolve(null)
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('binary',bytes?'readwrite':'readonly')
  const store=tx.objectStore('binary')
  const request=bytes?store.put(bytes,key):store.get(key)
  tx.oncomplete=()=>resolve(request.result)
  tx.onabort=tx.onerror=()=>reject(tx.error)
 }).catch(()=>null)
}
async function validHandBytes(file,bytes){
 if(!bytes||bytes.byteLength<100000)return false
 if(file.endsWith('.task')){
  if(bytes.byteLength!==7819105)return false
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===handModelHash
 }
 if(file.endsWith('.wasm'))return bytes.byteLength>8000000&&new DataView(bytes).getUint32(0)===0x0061736d
 const source=new TextDecoder().decode(bytes)
 return file.endsWith('.mjs')?source.includes('HandLandmarker'):source.includes('WebAssembly')&&source.includes('wasm')
}
async function handAsset(file,db,signal){
 const key=handRuntime+'/'+file
 if(handMemory.has(key))return handMemory.get(key)
 const cached=await cachedHandBytes(db,key)
 if(await validHandBytes(file,cached)){
  handMemory.set(key,cached);return cached
 }
 for(const url of handAssetUrls(file)){
  if(signal.aborted)throw signal.reason
  const cancel=new AbortController(),stop=()=>cancel.abort()
  signal.addEventListener('abort',stop,{once:true})
  let timeout=setTimeout(stop,9000)
  try{
   const response=await fetch(url,{signal:cancel.signal,credentials:'omit',referrerPolicy:'no-referrer'})
   if(!response.ok)continue
   clearTimeout(timeout);timeout=setTimeout(stop,35000)
   const bytes=await response.arrayBuffer()
   if(!await validHandBytes(file,bytes))continue
   handMemory.set(key,bytes)
   await cachedHandBytes(db,key,bytes)
   return bytes
  }catch(error){
   if(signal.aborted)throw error
  }finally{clearTimeout(timeout);signal.removeEventListener('abort',stop)}
 }
 throw Error(file.endsWith('.task')?'手部模型下载失败，请检查网络':'识别组件下载失败，请检查网络')
}
// This function is also serialised into a classic worker. MediaPipe's WASM
// loader uses importScripts there. The main-thread fallback uses a script tag.
async function handDetector(assets){
 const {HandLandmarker}=await import(assets.module)
 const detector=await HandLandmarker.createFromOptions({
  wasmLoaderPath:assets.loader,wasmBinaryPath:assets.wasm
 },{
  baseOptions:{modelAssetBuffer:new Uint8Array(assets.model),delegate:'CPU'},
  runningMode:'VIDEO',numHands:2,
  minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.48
 })
 // Exercise the complete graph before enabling the camera.
 try{
  const blank=typeof OffscreenCanvas==='function'?new OffscreenCanvas(160,120):document.createElement('canvas')
  blank.getContext('2d').fillRect(0,0,160,120)
  detector.detectForVideo(blank,1)
  return detector
 }catch(e){detector.close();throw e}
}
function handWorkerMain(make){
 let detector
 self.onmessage=async ({data})=>{
  try{
   if(data.init){
    detector=await make(data.init)
    self.postMessage({ready:true})
   }else{
    const {landmarks,handedness,handednesses}=detector.detectForVideo(data.frame,data.time)
    self.postMessage({landmarks,handedness:handedness||handednesses})
   }
  }catch(e){self.postMessage({failure:String(e)})}
  finally{data.frame?.close()}
 }
}
async function handWorker(assets,signal){
 const source='('+handWorkerMain.toString()+')('+handDetector.toString()+')'
 const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
 let worker,job,closed=false
 function close(){
  if(closed)return
  closed=true;worker?.terminate()
  signal.removeEventListener('abort',close)
  URL.revokeObjectURL(url)
  job?.reject(Error('识别进程已关闭'))
 }
 function send(data,transfer,ms){
  if(closed)return Promise.reject(Error('识别进程已关闭'))
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('识别进程超时')),ms)
   job={resolve,reject,timer}
   worker.postMessage(data,transfer)
  }).finally(()=>{clearTimeout(job.timer);job=null})
 }
 try{
  worker=new Worker(url)
  signal.addEventListener('abort',close,{once:true})
  worker.onerror=e=>{e.preventDefault();job?.reject(Error(e.message))}
  worker.onmessage=({data})=>data.failure?job?.reject(Error(data.failure)):job?.resolve(data)
  await send({init:assets},[],15000)
  return {close,background:true,async detect(video,time){
   const frame=await createImageBitmap(video)
   if(closed){frame.close();throw Error('已关闭')}
   return send({frame,time},[frame],2800)
  }}
 }catch(e){close();throw e}
}
async function loadHandModel(signal,report){
 const db=await handStore().catch(()=>null)
 const files=['vision_bundle.mjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm','hand_landmarker.task']
 let done=0,bytes
 report('准备双手识别 · 首次联网约 17 MB')
 try{
  bytes=await Promise.all(files.map(async file=>{
   const buffer=await handAsset(file,db,signal)
   if(!signal.aborted)report('准备双手识别 · '+(++done)+' / 4')
   return buffer
  }))
 }finally{db?.close()}
 if(signal.aborted)throw signal.reason
 report('正在验证双手识别')
 const urls=bytes.slice(0,3).map((b,i)=>URL.createObjectURL(new Blob([b],{type:i===2?'application/wasm':'text/javascript'})))
 const assets={module:urls[0],loader:urls[1],wasm:urls[2],model:bytes[3]}
 try{
  if(globalThis.Worker&&globalThis.OffscreenCanvas&&globalThis.createImageBitmap){
   try{return await handWorker(assets,signal)}
   catch(error){if(signal.aborted)throw error}
  }
  const model=await handDetector(assets)
  if(signal.aborted){model.close();throw signal.reason}
  return {background:false,close:()=>model.close(),detect:(video,t)=>model.detectForVideo(video,t)}
 }catch(error){
  if(signal.aborted)throw error
  console.warn('MediaPipe',error)
  throw Error('识别组件初始化失败，请重试或切换基础模式')
 }finally{urls.forEach(url=>URL.revokeObjectURL(url))}
}
