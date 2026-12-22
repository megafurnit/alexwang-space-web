import {invokeArt} from './arts.js'
export {Director}
// Durations count only the controllable part of each shot. Transitions and
// sword arts run to completion, even if the device draws at a low frame rate.
const sequence=[
 ['array',2.75],['fly',2.15,0,.95,.28],['fly',3.4,1,.99,.13],
 ['fly',2.65,2,1,0],['fly',3.4,2,0,1],['fly',3.15,3,-1,0],
 ['fly',6.9,0,0,-1],['fly',2.3,1,.98,.19],['array',1],
 ['art',.58,0],['art',.58,1],['art',.64,2],['array',2.45]
]
class Director{
 constructor(){this.active=false}
 start(s){
  this.previousStorm=s.storm;this.active=true;this.index=-1;this.remaining=0
  s.pendingArt=null;s.cameraStyle=0;s.spacing=1
 }
 stop(s){
  s.storm=this.previousStorm;this.active=false;s.input=[0,0];s.held=false
 }
 step(s,dt){
  if(s.art||s.mode==='launch'||s.mode==='return')return
  if(s.pendingArt!=null&&!s.strike){invokeArt(s,s.pendingArt);return}
  if(!this.active)return
  this.remaining-=dt
  if(this.remaining>0)return
  this.index=(this.index+1)%sequence.length
  const [type,seconds,arg,x,y]=sequence[this.index]
  s.storm=this.index===2||this.index===3||this.index===6||this.index===7||this.index===9||this.index===11
  this.remaining=seconds;s.input=[0,0];s.held=false
  if(type==='array')s.recall()
  if(type==='art')invokeArt(s,arg)
  if(type==='fly'){
   s.setForm(arg);s.held=true;s.input=[x,y]
   if(this.index===7)s.cast()
  }
 }
}
