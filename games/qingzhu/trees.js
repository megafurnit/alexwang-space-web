// Eight deterministic foliage silhouettes. Bake colour variations, branch
// shadows and coverage once at startup, then share one atlas across all tiles.
export {forestAtlas}
function forestAtlas(){
 const W=256,H=384,width=4*W,height=2*H,rgba=new Uint8Array(width*height*4)
 let rng=983
 const roll=()=>((rng=Math.imul(rng,1664525)+1013904223>>>0)/4294967296)
 for(let tile=0;tile<8;tile++){
  const tx=tile%4*W,ty=(tile>>2)*H,pine=tile<4
  function dab(x,y,r,v,bark=false){
   const x0=Math.max(2,Math.floor(x-r)),x1=Math.min(W-3,Math.ceil(x+r))
   const y0=Math.max(2,Math.floor(y-r)),y1=Math.min(H-3,Math.ceil(y+r))
   for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
    if((i-x)**2+(j-y)**2>r*r)continue
    const k=4*((j+ty)*width+i+tx)
    rgba[k]=Math.min(255,Math.max(12,v))
    rgba[k+1]=bark?0:255
    rgba[k+2]=Math.min(255,Math.max(0,(j/H)*195+(112-i)*.4))
    rgba[k+3]=255
   }
  }
  function branch(x,y,X,Y,w){
   const steps=1+Math.ceil(Math.hypot(X-x,Y-y))
   for(let i=0;i<=steps;i++){
    const f=i/steps
    dab(x+(X-x)*f,y+(Y-y)*f,Math.max(.84,w*(1-.64*f)),82+roll()*32,true)
   }
  }
  function sprig(x,y,r,light){
   for(let n=0;n<43;n++){
    const a=roll()*Math.PI*2,dist=Math.sqrt(roll())*r
    const u=Math.cos(a)*dist,v=Math.sin(a)*dist
    dab(x+u,y+v*.71,.86+roll()*r*.198,light+(v-u)*2+roll()*46)
   }
  }
  const lean=(roll()-.5)*22
  branch(128,3,128+lean,pine?354:287,pine?4.2:4.8)
  if(pine){
   const profile=.84+roll()*.28
   for(let n=0;n<145;n++){
    const y=47+n*2.2,f=y/H,x=128+lean*f
    const sign=n%2?-1:1,reach=(1-f)**.75*(35+76*roll())*profile
    const fall=reach*(.18+roll()*.42)
    branch(x,y,x+sign*reach,y-fall,1.5)
    for(let k=0;k<9;k++){
     const u=.11*k
     const X=x+sign*reach*u,Y=y-fall*u+u*u*u*9+roll()*7
     sprig(X,Y,4+(1-f)*8,42+86*f+roll()*52+sign*-13)
    }
   }
   for(let j=0;j<13;j++)sprig(128+lean,354+j*1.6,7-j*.35,167)
  }else{
   const clusters=[]
   const spin=roll()*6.283
   const spread=.78+roll()*.18
   for(let n=0;n<31;n++){
    const k=n/31,az=n*2.4+spin
    const y=115+184*k,x=128+lean*y/290
    const breadth=(1-Math.pow(Math.abs(2*k-1),2))**.46
    const endX=x+Math.cos(az)*spread*(56+roll()*26)*breadth
    const endY=y+24+roll()*39
    const bx=x+(endX-x)*.42,by=y+(endY-y)*.25
    branch(x,y,bx,by,2.4);branch(bx,by,endX,endY,1.82)
    for(let m=0;m<3;m++){
     const X=endX+roll()*33-16,Y=endY+roll()*29-12
     branch(endX,endY,X,Y,1.1)
     clusters.push([X,Y,roll()])
    }
   }
   clusters.sort((a,b)=>a[2]-b[2])
   for(const [x,y,z] of clusters){
    const base=38+(y-92)*.28+z*32+(128-x)*.27
    for(let n=0;n<9;n++){
     const u=roll()-.5,v=roll()-.5
     sprig(x+u*32,y+v*23,4+roll()*8,base+v*73-u*42+roll()*34)
    }
   }
  }
 }
 return {width,height,rgba}
}
