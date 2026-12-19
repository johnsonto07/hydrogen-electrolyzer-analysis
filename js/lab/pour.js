import * as T from 'three'
import {clamp} from './util.js'
import {reserveSpec} from './glassware.js'
import {glass,unlit} from './finish.js'

import {POUR_MS,pourStart,pourEnd} from './timing.js'
const {r,wall,base,h,overhang}=reserveSpec
const R=r-wall-.006, bottom=base+.004, H=h-.024
const startY=1.125, endY=.407, firstSlope=(H-startY)/R
const pi=Math.PI, clamp01=x=>clamp(x,0,1)
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b)
const here=new T.Vector3(2.405,0,.59)
const spout=new T.Vector3(-r-overhang,h-.032,0)
const aim=new T.Vector3(.436,5.64,1.12)
const scratch=new T.Vector3()
// Integral of max(0, C - x * slope - bottom) across the circular cross section.
// Normalizing by the cross section gives an equivalent upright fill height.
export function equivalentHeight(C,slope){
 if(slope<1e-6)return Math.max(bottom,C)
 const q=clamp((C-bottom)/(slope*R),-1,1),f=Math.sqrt(Math.max(0,1-q*q))
 return bottom+((C-bottom)*(q*f+Math.asin(q)+pi/2)+(2/3)*slope*R*f*f*f)/pi
}
function spillSlope(level){
 let a=firstSlope,b=6
 for(let i=0;i<23;i++){
   const s=(a+b)*.5
   if(equivalentHeight(H-R*s,s)>level)a=s
   else b=s
 }
 return (a+b)*.5
}
const finalSlope=spillSlope(endY)
function intercept(slope,level){
 if(slope*R+bottom<=level)return level
 let lo=bottom-R*slope,hi=level
 for(let i=0;i<22;i++){
   const c=(lo+hi)*.5
   if(equivalentHeight(c,slope)<level)lo=c
   else hi=c
 }
 return .5*(lo+hi)
}
export function poseAt(u){
 const fraction=smooth(pourStart,pourEnd,u)
 const lift=smooth(0,.248,u)*(1-smooth(.823,1,u))
 const approach=smooth(.096,.305,u)*(1-smooth(.788,.936,u))
 const slope=u<pourStart?firstSlope*smooth(.167,pourStart,u):
   u<=pourEnd?spillSlope(startY-(startY-endY)*fraction):finalSlope*(1-smooth(pourEnd,.888,u))
 const fill=intercept(slope,startY-(startY-endY)*fraction)
 return {slope,fill,approach,lift,fraction}
}
// A reusable stream with a wet neck at the lip and a falling, narrowing jet.
// The traveling leading and trailing edges follow the same clock as the level.
export function createPour(scene,reserve,fillReserve,glassShadow,smallHalo){
 const group=new T.Group();group.name='Water transfer';scene.add(group)
 const slices=49,segments=14,idx=[]
 const geo=new T.BufferGeometry()
 const pos=new T.BufferAttribute(new Float32Array((slices+1)*segments*3),3).setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',pos)
 for(let i=0;i<slices;i++)for(let j=0;j<segments;j++){
   const a=i*segments+j,b=i*segments+(j+1)%segments
   idx.push(a,b,a+segments,b,b+segments,a+segments)
 }
 geo.setIndex(idx)
 const jet=new T.Mesh(geo,glass('jet'))
 jet.renderOrder=21;jet.frustumCulled=false;jet.name='Falling water'
 jet.material.side=T.DoubleSide;jet.material.forceSinglePass=true;group.add(jet)
 const rings=[]
 for(let i=0;i<4;i++){
   const m=new T.Mesh(new T.TorusGeometry(1,.011,6,64),unlit(0xdfeaff,{transparent:true,depthWrite:false}))
   m.rotation.x=-pi/2;m.renderOrder=19;rings.push(m);group.add(m)
 }
 const sprays=new T.InstancedMesh(new T.SphereGeometry(1,9,7),glass('bubble'),24)
 sprays.frustumCulled=false;sprays.renderOrder=22;group.add(sprays)
 const dummy=new T.Object3D()
 const lip=new T.Vector3(),neck=new T.Vector3(),hit=new T.Vector3()
 const tip=new T.Vector3(),tangent=new T.Vector3(),normal=new T.Vector3(),offset=new T.Vector3()
 const centers=Array.from({length:slices+1},()=>new T.Vector3())
 let previous=false,used=false
 function rest(){
   reserve.position.copy(here);reserve.rotation.set(0,-.17,0,'YXZ')
   glassShadow.material.opacity=.95;smallHalo.material.opacity=.52
   fillReserve(used?endY:startY,0);group.visible=false
 }
 rest()
 function pour(u,level){
   if(!u){if(previous){used=true;rest()}previous=false;return null}
   previous=true
   const time=u*POUR_MS*.001
   const {slope,fill,lift,approach}=poseAt(u)
   const yaw=-.17*(1-approach)-.154*approach
   reserve.rotation.set(0,yaw,Math.atan(slope),'YXZ')
   scratch.copy(spout).applyQuaternion(reserve.quaternion)
   const rise=2.475*lift
   reserve.position.set(
    T.MathUtils.lerp(here.x,aim.x-scratch.x,approach),
    T.MathUtils.lerp(rise,aim.y-scratch.y,approach)+.32*Math.sin(approach*pi),
    T.MathUtils.lerp(here.z,aim.z-scratch.z,approach)+.446*Math.sin(approach*pi))
   glassShadow.material.opacity=.95*(1-lift);smallHalo.material.opacity=.52*(1-lift)
   // Show the residual volume at rest. A repeated dose is staged during the next lift.
   fillReserve(fill-(used?(startY-endY)*(1-smooth(0,.124,u)):0),slope)
   group.visible=u>pourStart&&u<pourEnd+.119
   if(!group.visible)return null
   reserve.updateMatrixWorld()
   lip.copy(spout).applyMatrix4(reserve.matrixWorld)
   neck.set(-R+.014,H-.016,0).applyMatrix4(reserve.matrixWorld)
   hit.set(aim.x-.404+.017*Math.sin(11*time),level-.025,aim.z-.223+.02*Math.cos(7*time))
   // Parameter s is proportional to flight time. Height follows a quadratic arc.
   const flight=.032,head=clamp01((u-pourStart)/flight),tail=clamp01((u-pourEnd)/flight)
   jet.visible=head>tail
   if(jet.visible){
    for(let i=0;i<=slices;i++){
      const s=T.MathUtils.lerp(tail,head,i/slices),p=centers[i]
      if(s<.115)p.copy(neck).lerp(lip,s/.115)
      else{
        const f=(s-.115)/.885
        p.set(lip.x+(hit.x-lip.x)*f+.007*f*Math.cos(time*17-f*14),
          lip.y+(hit.y-lip.y)*(.34*f+.66*f*f),
          lip.z+(hit.z-lip.z)*f+.009*f*Math.sin(time*11-f*9))
      }
    }
    for(let i=0;i<=slices;i++){
     const s=T.MathUtils.lerp(tail,head,i/slices)
     tangent.copy(centers[Math.min(slices,i+1)]).sub(centers[Math.max(i-1,0)]).normalize()
     normal.set(-tangent.y,tangent.x,0).normalize()
     offset.crossVectors(tangent,normal).normalize()
     const born=u-flight*s
     const gain=smooth(pourStart,pourStart+.052,born)*(1-smooth(pourEnd-.057,pourEnd,born))
     const radius=(.011+.077*Math.sqrt(gain))/Math.sqrt(1+1.84*s)
     for(let j=0;j<segments;j++){
       const a=j*2*pi/segments
       const amp=radius*(1+.077*Math.sin(3*a+s*11-time*9)+.061*Math.cos(s*28-time*18))
       tip.copy(centers[i]).addScaledVector(normal,Math.cos(a)*amp).addScaledVector(offset,Math.sin(a)*amp*(1+.52*(1-smooth(.0,.26,s))))
       pos.setXYZ(i*segments+j,tip.x,tip.y,tip.z)
     }
    }
    pos.needsUpdate=true;geo.computeVertexNormals()
   }
   const impact=u-pourStart-flight,strength=smooth(0,.042,impact)*(1-smooth(pourEnd-.008,pourEnd+.101,u))
   const reach=1.412-Math.hypot(hit.x,hit.z)
   for(let i=0;i<rings.length;i++){
     const q=((impact/.103)+i*.25)%1,m=rings[i]
     m.visible=strength>0&&q>=0
     if(!m.visible)continue
     m.position.set(hit.x,level+.019,hit.z)
     m.scale.setScalar(.06+q*reach)
     m.material.opacity=.76*(1-q)*strength
   }
   sprays.count=0
   if(strength>0)for(let i=0;i<24;i++){
     const progress=(time*(2.45+.21*Math.sin(i))+i*.618034)%1,a=9.239*i
     const d=(.064+progress*(.139+.102*Math.sin(8*i)))
     const rise=i<12?.129*4*progress*(1-progress):-.23*(1-progress)
     dummy.position.set(hit.x+Math.cos(a)*d,level+rise*strength,hit.z+Math.sin(a)*d)
     dummy.scale.setScalar((.016+.017*Math.cos(811*i)**2)*Math.sin(progress*pi)*strength)
     dummy.updateMatrix();sprays.setMatrixAt(sprays.count++,dummy.matrix)
   }
   sprays.instanceMatrix.needsUpdate=true
   return strength>0?{time,x:hit.x,z:hit.z,strength}:null
 }
 pour.reset=()=>{previous=used=false;rest()}
 return pour
}
