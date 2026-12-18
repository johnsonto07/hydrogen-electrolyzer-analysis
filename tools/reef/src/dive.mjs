// Projection parameters must agree with render/driver.inc. The MP4 contains
// only scenery for this part of the shot. Every animal is still a live object.
import {passage,cycle} from './ocean.mjs'
import {reefRect} from './layers.mjs'
export const diveSeconds=7, swimEnd=3.55
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const mix=(a,b,t)=>a+(b-a)*t
const ease=(a,b,t)=>{t=clamp((t-a)/(b-a));return t*t*(3-2*t)}
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const vx=.425,vy=.777
export function shot(W,H,t,biasX=0,biasY=0){
 const base=reefRect(W,H,1,biasX,biasY)
 const rest=ease(.05,2.26,t)
 const contain=Math.min(W,16*H/9)
 // Stay full bleed through the rim. Change the aperture while the scale is
 // accelerating, before the annotations enter. Protect the equation on phones.
 const iris=ease(4.58,6.80,t)
 const width=base.width*Math.pow(contain/base.width,iris), height=width*9/16
 const left=(W-width)*.5+(base.left-(W-base.width)*.5)*(1-rest)
 const top=(H-height)*.5-biasY*(1-rest)
 const z=t*t
 const cx=mix(vx,.5,ease(.02,2.57,t))+.019*Math.sin(t*2.73)*ease(0,2,t)*ease(4.1,2.34,t)
 const cy=mix(vy,.545,ease(.34,2.65,t))+.024*ease(2.65,3.43,t)
 const dx=.148*Math.sin(z*.446)*ease(0,1.32,t)
 const dy=.26*ease(.16,2.5,t)-.056*ease(2.5,3.4,t)
 function project(distance){
   const k=1/Math.max(.035,1-z/distance)
   if(z>distance*.966)return {left:W*3,top:H*3,width:W,height:H,passed:true}
   return {left:left+width*(cx-(vx+dx/distance)*k),top:top+height*(cy-(vy+dy/distance)*k),width:width*k,height:height*k}
 }
 const middle=project(8.05),near=project(4.65)
 return {left,top,width,height,cx,cy,dx,dy,iris,middle,near}
}

// Start from the state on the first DECODED frame. No animal is teleported,
// and a fish already escaping from a touch carries its speed into the shot.
export function beginSwim(ocean){
 const start=ocean.shark.loop||0, runners=ocean.fish.map(c=>{
   const side=c.u-.49-(c.kind===3?.063:.038)*Math.cos(c.heading)+.025*Math.sin(c.phase)>0?1:-1
   const startle=.09+.73*(1-clamp(c.depth))+.23*(1+Math.cos(c.phase))*.5
   return {u:c.u,v:c.v,side,startle,heading:c.heading,tilt:c.tilt,rate:c.turnRate,
    speed:c.speed,bank:c.bank,stroke:c.swimTime,exitPitch:(c.v<.58?-.21:.07)+.33*Math.sin(4.5*c.phase),
    exitDepth:-.16-.38*(.5+.5*Math.sin(c.phase*3.2))}
 })
 let last=0
 function steer(c,r,t,dt,W,H){
   const little=c.kind===3, age=t-r.startle
   const push=ease(0,.45,age)
   const target=Math.atan2(r.exitDepth,-r.side)
   const bearing=c.heading+wrap(target-c.heading)*push+.17*Math.sin(age*3+c.phase)*push
   const error=wrap(bearing-r.heading)
   const maxSpeed=(little?6.6:4.5)*(.57+.57*push)
   r.rate+= (clamp(error*6,-maxSpeed,maxSpeed)-r.rate)*(1-Math.exp(-dt*9))
   r.heading=wrap(r.heading+dt*r.rate)
   const beat=push*(.69+.31*ease(1.5,.4,age))
   const glide=1-.39*ease(.47,2.59,Math.abs(error))
   const speed=mix(c.speed,c.pace*glide*(little?3.68:3.5),beat)
   r.speed+=(speed-r.speed)*(1-Math.exp(-dt*7))
   const pitch=mix(c.tilt,r.exitPitch+.19*Math.cos(age*3.8+c.phase)*ease(.16,.84,age),push)
   r.tilt+=(pitch-r.tilt)*(1-Math.exp(-dt*6))
   r.bank+=(-.08+clamp(.16*r.rate,-.62,.62)-r.bank)*(1-Math.exp(-dt*7.8))
   r.stroke+=dt*(.61+.47*r.speed/c.pace+.11*Math.abs(r.rate))
   const distance=dt*r.speed*(W/H<=1.1?1.32:1)
   r.u-=Math.cos(r.heading)*Math.cos(r.tilt)*distance
   r.v+=Math.sin(r.tilt)*distance*(W/H<=1.1?.48:Math.min(W/H,2.1))
 }
 return function project(t,W,H,view){
   const portrait=W/H<=1.1
   const s=ocean.shark
   // Keep its independent itinerary and stroke phase. The camera slips under
   // its path. A departing shark recedes, an approaching shark passes overhead.
   const time=(start+t+1.87*t*t/(.91+t))%cycle
   const a=passage(time),away=.5-.5*Math.sin(a.yaw)
   const lift=ease(.2,2.38,t)
   const retreat=Math.max(0,t-.87)
   const size=(1+.133*ease(.1,.96,t))/(1+(.28+.76*away)*retreat**2)
   const maxLen=Math.min(W*(portrait?.86:.511),H*.938)
   const u=.5+(a.x-.5)*(portrait?.54:1)+.058*lift*(-Math.cos(a.yaw))+.026*lift
   const y=(portrait?.221+(a.y-.25)*.55:a.y)-lift*(.371-.370*away)*ease(.61,.03,away)+.022*ease(1.3,2.69,t)
   Object.assign(s,{x:W*u,y:H*y,length:maxLen*size/a.d,swimTime:a.swimTime,loop:time,
    yaw:a.yaw,pitch:a.pitch,roll:a.roll,front:false,depth:1/a.d,z:-1270-a.d*164,
    haze:mix(a.haze,.83,ease(.63,3.1,t)),inView:t<swimEnd})
   s.visibility=1-ease(2.34,3.36,t)
   const steps=Math.ceil(Math.max(0,t-last)*90)
   const dt=steps>0?(t-last)/steps:0
   for(let i=0;i<runners.length;i++){
     const r=runners[i],c=ocean.fish[i]
     for(let j=0;j<steps;j++)steer(c,r,last+(j+1)*dt,dt,W,H)
     const f=clamp(c.depth)
     const distance=c.front?7.86-3.12*(f-.38):15.4-8.13*f
     const mag=1/Math.max(.28,1-t*t/distance)
     const rise=ease(.05,2.65,t)
     const x=W*(.5+(r.u-.5+.018*rise)*mag)
     const y=H*(.5+(r.v-.5)*mag-.115*rise)
     const length=Math.min(W,H*1.88)*c.body*(portrait?1.55:1)*(.59+.563*f)*mag
     const fade=1-ease(.73,.965,t/Math.sqrt(distance))
     Object.assign(c,{x,y,length,pitch:r.tilt,roll:r.bank,yaw:r.heading,swimTime:r.stroke,
       visibility:fade,inView:fade>.001&&x>-.6*length&&x<W+.6*length&&y>-.5*length&&y<H+.5*length})
   }
   last=t
 }
}
