// Lightweight, fully local fallback for a fixed camera. It counts separated,
// upward fingers from the foreground silhouette, not anatomical joints.
export {SilhouetteHands}
class SilhouetteHands {
 constructor(background,w,h){
  this.bg=background.slice()
  this.w=w;this.h=h
  this.xy=new Int32Array(w*h)
  this.mask=new Uint8Array(w*h)
  this.dist=new Uint16Array(w*h)
  this.ids=new Int32Array(w*h)
  this.neighbors=[-1,1,-w,w]
 }
 read(pixels){
  const {w,h,bg,mask,dist,ids,xy,neighbors}=this
  const n=w*h
  ids.fill(0);dist.fill(0)
  for(let i=0;i<n;i++){
   const k=i*4
   const r=pixels[k]-bg[k],g=pixels[k+1]-bg[k+1],b=pixels[k+2]-bg[k+2]
   mask[i]=Math.abs(r)+Math.abs(g)+Math.abs(b)+.8*(Math.abs(r-g)+Math.abs(g-b))>74?1:0
  }
  // Majority filtering and a chamfer distance transform. The largest
  // inscribed circle above the wrist supplies an approximate palm scale.
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const i=y*w+x
   const s=mask[i]+mask[i-1]+mask[i+1]+mask[i-w]+mask[i+w]+mask[i-w-1]+mask[i-w+1]+mask[i+w-1]+mask[i+w+1]
   if(s>=5)dist[i]=Math.min(3+dist[i-1],3+dist[i-w],4+dist[i-w-1],4+dist[i-w+1])
  }
  for(let y=h-2;y>0;y--)for(let x=w-2;x>0;x--){
   const i=y*w+x
   if(dist[i])dist[i]=Math.min(dist[i],3+dist[i+1],3+dist[i+w],4+dist[i+w-1],4+dist[i+w+1])
  }
  const hands=[]
  let label=0
  for(let seed=w;seed<n-w;seed++){
   if(!dist[seed]||ids[seed])continue
   label++;ids[seed]=label;xy[0]=seed
   let size=1,peak=seed,score=0
   for(let i=0;i<size;i++){
    const a=xy[i],s=dist[a]/(1+(a-seed)/n*.95)
    if(s>score){peak=a;score=s}
    for(let j=0;j<4;j++){
     const b=a+neighbors[j]
     if(dist[b]&&!ids[b]){ids[b]=label;xy[size++]=b}
    }
   }
   const px=peak%w,py=Math.floor(peak/w),radius=dist[peak]/3
   if(size<150||size>n*.215||radius<5||radius>h*.24||py<radius||py>h-radius)continue
   const center=[px/w,py/h]
   let tips=[],rows=[0,0,0,0,0,0],best=[],highest=py
   const left=Math.max(1,Math.floor(px-2.35*radius)),right=Math.min(w-2,Math.ceil(px+2.35*radius))
   for(let y=Math.max(1,Math.floor(py-radius*3.65));y<=py-radius*.96;y++){
    const runs=[]
    let x=left
    while(x<=right){
     if(ids[y*w+x]!==label){x++;continue}
     highest=Math.min(highest,y)
     const start=x
     while(x<=right&&ids[y*w+x]===label)x++
     const width=x-start
     if(width>=Math.max(2,radius*.115)&&width<=radius*.88)runs.push([(x+start-1)*.5/w,y/h])
    }
    const count=runs.length
    if(!count||count>5)continue
    rows[count]++
    if(!best[count])best[count]=runs
   }
   if(py-highest>=radius*1.54){
    for(let i=5;i>=1;i--)if(rows[i]>=Math.max(3,radius*.235)){tips=best[i];break}
   }
   if(!tips.length&&py-highest>radius*1.65)continue
   const pose=['fist','point','two','three','four','open'][tips.length]
   const tip=tips.length?[tips.reduce((sum,p)=>sum+p[0],0)/tips.length,tips[0][1]]:center
   hands.push({center,tip,tips,pose,radius:radius/w})
  }
  return {silhouettes:hands.sort((a,b)=>b.radius-a.radius).slice(0,2)}
 }
}
