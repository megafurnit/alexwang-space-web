// Terrain vertices and the collision surface are sampled on the same world grid.
export {Land,waterline,tileWidth,cloudFloor,cloudTop}
const tileWidth=120,waterline=-51,cloudFloor=92,cloudTop=140
const landClamp=v=>Math.min(1,Math.max(0,v))
const ramp=v=>{v=landClamp(v);return v*v*(3-2*v)}
function rand2(x,z,seed){
 let n=(Math.imul(1597334677,x)^Math.imul(3812015801,z)^seed)
 n=Math.imul(n^(n>>>16),0x7feb352d)
 n=Math.imul(n^(n>>>15),0x846ca68b)
 return ((n^(n>>>16))>>>0)/4294967296
}
function terrainNoise(x,z,seed){
 const i=Math.floor(x),k=Math.floor(z),u=ramp(x-i),v=ramp(z-k)
 return (rand2(i,k,seed)*(1-u)+rand2(i+1,k,seed)*u)*(1-v)
        +(rand2(i,k+1,seed)*(1-u)+rand2(i+1,k+1,seed)*u)*v
}
class Land{
 constructor(seed=17229){
  this.seed=seed
  this.local=new Map()
  this.scars=[];this.cells=new Map();this.revisions=new Map();this.generation=0
 }
 // Keep only the affected tiles dirty. The same cuts are applied to the GPU
 // terrain and the CPU height queries made by the flight controller.
 carve(a,b,width,depth){
  const dx=b[0]-a[0],dz=b[2]-a[2]
  const cut={a,b,width,depth,dx,dz,inv:1/Math.max(.001,dx*dx+dz*dz)}
  const update=(item,add)=>{
   const reach=item.width*1.7+12
   const lo=k=>Math.floor((Math.min(item.a[k],item.b[k])-reach)/tileWidth)
   const hi=k=>Math.floor((Math.max(item.a[k],item.b[k])+reach)/tileWidth)
   for(let x=lo(0);x<=hi(0);x++)for(let z=lo(2);z<=hi(2);z++){
    const key=x+','+z,cell=this.cells.get(key)||[]
    if(add)cell.push(item)
    else cell.splice(cell.indexOf(item),1)
    if(cell.length)this.cells.set(key,cell)
    else this.cells.delete(key)
    this.local.delete(key);this.revisions.set(key,++this.generation)
   }
  }
  this.scars.push(cut);update(cut,true)
  if(this.scars.length>32)update(this.scars.shift(),false)
  return cut
 }
 damage(x,z,mask=false){
  if(!this.scars.length)return 0
  const list=this.cells.get(Math.floor(x/tileWidth)+','+Math.floor(z/tileWidth))
  if(!list)return 0
  let v=0
  for(const {a,width,depth,dx,dz,inv} of list){
   const u=x-a[0],w=z-a[2],f=landClamp((u*dx+w*dz)*inv)
   const r=Math.hypot(u-dx*f,w-dz*f)/width
   if(r>=1.58)continue
   const grit=terrainNoise(x/4,z/4,this.seed+92)
   const k=r*(.9+grit*.21)
   if(mask)v=Math.max(v,1-ramp((k-.42)/.93))
   else v+=depth*(.2*ramp(1-Math.abs(k-1.05)*3.2)*(.55+grit)-ramp(1-k)*(.82+.35*grit))
  }
  return mask?v:Math.max(-43,v)
 }
 field(x,z){
  const q=this.seed
  const roll=terrainNoise(x/175,z/175,q)
  const fine=terrainNoise(x/34,z/34,q+1)
  const life=terrainNoise(x/285+.86,z/285+.26,q+2)
  const climate=terrainNoise(x/380+.52,z/380+.78,q+3)
  const base=terrainNoise(x/89,z/89,q+4)
  const cold=ramp((climate-.49)/.29)
  const warm=ramp((life-.41)/.32)*(1-cold)
  const ridge=1-Math.abs(2*base-1)
  const high=terrainNoise(x/228+.41,z/228+.34,q+8)
  const relief=ramp((high-.27)/.54)
  const cut=terrainNoise(x/12,z/12,q+9)-.5
  const crease=terrainNoise(x/29+roll*1.4,z/27+fine*.47,q+20)
  const spur=1-Math.abs(crease*2-1)
  const crag=relief*(22+62*cold+18*warm)*(ridge*.68+roll*.55+spur*.17)
  let y=waterline-2+roll*20+fine*4+cut*1.3+crag+relief*17
  y+=warm*relief*9*ramp((base-.34)/.23)+relief*cut*8+(terrainNoise(x/6,z/6,q+33)-.5)*(1+2*relief)
  // Meandering tributaries and closed basins. Keep the start valley clear.
  const bend=(terrainNoise(x/480,z/320,q+14)-.5)*156*ramp((Math.abs(x)+Math.abs(z)-180)/270)
  const river=Math.abs(Math.sin((x+bend+27+67*Math.sin(z*.012)+22*Math.sin(z*.034+1.1)+34*(fine-.5))*.0078))
  const lake=terrainNoise(x/175+.65,z/175+.15,q+12)
  const shore=Math.min(river-.074-(1-roll)*.065,(lake-.265)*2.8)
  const bank=ramp((shore+.1)/(.39+.37*relief))
  y=waterline-6+(y-waterline+6)*bank
  const valley=ramp((Math.hypot(x,z+45)-113)/163)
  y=Math.min(y,-34+valley*180+fine*3+cut*1.25+roll*4)
  return [y+this.damage(x,z),cold,warm,life,relief]
 }
 region(x,z){
  const [y,c,a,m,r]=this.field(x,z)
  return y<waterline?'碧水泽':c>.52?'霜雪岭':a>.52?'丹枫谷':r>.58?'苍岩峰':m<.33?'风草原':'青松涧'
 }
 grid(i,j,step=3){
  const key=i+','+j
  if(step===3&&this.local.has(key))return this.local.get(key)
  const n=tileWidth/step,stride=n+1,samples=new Float32Array(stride*stride*5)
  for(let z=0;z<=n;z++)for(let x=0;x<=n;x++)
   samples.set(this.field(i*tileWidth+x*step,j*tileWidth+z*step),5*(z*stride+x))
  if(step===3){
   if(this.local.size>=64)this.local.delete(this.local.keys().next().value)
   this.local.set(key,samples)
  }
  return samples
 }
 height(x,z){
  const i=Math.floor(x/tileWidth),j=Math.floor(z/tileWidth)
  const a=this.grid(i,j),u=(x-i*tileWidth)/3,v=(z-j*tileWidth)/3
  const xi=Math.min(39,Math.floor(u)),zi=Math.min(39,Math.floor(v)),idx=(xi+zi*41)*5
  const dx=u-xi,dz=v-zi
  const y=dx+dz<=1?a[idx]*(1-dx-dz)+a[idx+5]*dx+a[idx+205]*dz:
   a[idx+210]*(dx+dz-1)+a[idx+5]*(1-dz)+a[idx+205]*(1-dx)
  return Math.max(waterline,y)
 }
 // Each patch contains ground, seam skirts, trees and the water surface.
 patch(i,j,lod){
  const step=[3,6,12][lod],n=tileWidth/step,stride=n+1
  const x0=i*tileWidth,z0=j*tileWidth,s=this.grid(i,j,step)
  const out=[],indices=[],trees=[],shadows=new Float32Array(stride*stride)
  function vertex(x,y,z,c,w,kind,nx=0,ny=1,nz=0){
   const k=out.length/9
   out.push(x,y,z,c,w,kind,nx,ny,nz)
   return k
  }
  let wet=false
  for(let z=0;z<=n;z++)for(let x=0;x<=n;x++){
   const id=z*stride+x,u=id*5,px=x0+x*step,pz=z0+z*step
   const y=s[u],c=s[u+1],w=s[u+2]
   const read=(dx,dz)=>{
    const a=x+dx,b=z+dz
    return a>=0&&a<=n&&b>=0&&b<=n?s[5*(a+b*stride)]:this.field(px+dx*step,pz+dz*step)[0]
   }
   const L=read(-1,0),R=read(1,0),F=read(0,-1),B=read(0,1)
   const slopeX=(L-R)/step*.5,slopeZ=(F-B)/step*.5
   const cavity=Math.min(.42,Math.max(0,((L+R+F+B)*.25-y)/step)*.56)
   const burn=this.damage(px,pz,true)
   vertex(px,y,pz,c,w,-cavity,slopeX,1+burn,slopeZ)
   wet||=y<=waterline
   if(x===n||z===n)continue
   indices.push(id,id+stride,id+1,id+stride,id+stride+1,id+1)
   if(burn>.08||lod===2||y<waterline+1||y>25||Math.hypot(slopeX,slopeZ)>1.26)continue
   const rnd=rand2(px,pz,this.seed+32)
   const grove=terrainNoise(px/39,pz/39,this.seed+76)
   const density=(.18+.36*ramp((s[u+3]-.18)*3)+c*.24)*(.3+grove*1.07)
   if(rnd>density)continue
   const seed=rand2(px,pz,this.seed+51)
   const dx=(rand2(px,pz,this.seed+17)-.5)*2.5,dz=(rand2(px,pz,this.seed+48)-.5)*2.5
   const ht=(3.8+seed*7.8)*(.8+.38*grove)
   trees.push([px+dx,y-slopeX*dx-slopeZ*dz-.55,pz+dz,c,w,seed,ht])
   // Approximate the tree's footprint and cast shade on the nearby ground.
   const reach=Math.round(ht/step)
   for(let b=0;b<=reach;b++){
    const k=x-Math.round(b*.53),j=z+b
    if(k<0||j>n)continue
    const shade=(1-b/(reach+1))*.52
    shadows[k+j*stride]=Math.max(shadows[k+j*stride],shade)
   }
  }
  for(let k=0;k<shadows.length;k++)out[9*k+5]=Math.min(out[9*k+5],-shadows[k])
  for(let k=0;k<n;k++){
   for(const [a,b] of [[k,k+1],[stride*n+k,stride*n+k+1],[k*stride,(k+1)*stride],[k*stride+n,(k+1)*stride+n]]){
    const skirt=id=>vertex(out[9*id],out[9*id+1]-15,out[9*id+2],out[9*id+3],out[9*id+4],-.45)
    const c=skirt(a),d=skirt(b)
    indices.push(a,b,c,b,c,d)
   }
  }
  if(wet){
   const a=out.length/9
   for(let k=0;k<4;k++)vertex(x0+tileWidth*(k%2),waterline,z0+tileWidth*(k>>1),0,0,1)
   indices.push(a,a+1,a+2,a+2,a+1,a+3)
  }
  for(const [x,y,z,c,w,seed,ht] of trees){
   const k=out.length/9
   for(let j=0;j<4;j++)vertex(x,y,z,c,w,3+seed,j%2,j>>1,ht)
   indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  return {vertices:new Float32Array(out),indices:new Uint16Array(indices)}
 }
}
