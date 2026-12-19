import * as T from 'three'
import {glass,unlit} from './finish.js'
import {clamp} from './util.js'

const PI=Math.PI, TAU=PI*2
export const cellSpec={r:1.5,h:3.48,heel:.219,wall:.066,base:.149,overhang:.17,side:1}
export const reserveSpec={r:.658,h:1.684,heel:.124,wall:.043,base:.093,overhang:.132,side:-1}

// Closed swept profile. The inner and outer surfaces connect at a rolled rim.
// The pouring lip is continuous with the wall, including the inside of the spout.
export function vesselGeometry({r,h,heel,wall,base,overhang,side}){
 const stations=[], n=128
 function step(radius,y,edge=0,flare=0){stations.push({radius,y,edge,flare})}
 step(0,.022,.025)
 step((r-heel)*.71,.019,.025)
 step((r-heel)*.905,.006,.25)
 step(r-heel,.006,.28)
 for(let j=1;j<=10;j++){
   const t=PI*.5*j/10
   step(r-heel+heel*Math.sin(t),.006+heel*(1-Math.cos(t)),.45*(1-j/11))
 }
 const lip=wall*.56
 step(r,heel*1.48)
 step(r,h*.69)
 step(r,h-.36)
 step(r,h-.205,0,.14)
 step(r+.002,h-.121,.06,.43)
 step(r+.009,h-.085,.12,.681)
 step(r+lip*.43,h-.057,.32,.895)
 const rimR=r+lip*.52
 for(let j=0;j<=12;j++){
   const a=PI*j/12
   step(rimR+lip*(Math.cos(a)-.7),h-lip+lip*Math.sin(a),.82,1)
 }
 const inner=r-wall,insideHeel=heel*.72
 step(inner+.021,h-.075,.36,.80)
 step(inner+.005,h-.137,.12,.39)
 step(inner,h-.207,.055,.14)
 step(inner,h-.359)
 step(inner,base+insideHeel+.04)
 step(inner,base+insideHeel,.05)
 for(let j=1;j<=9;j++){
   const t=PI*.5*j/9
   step(inner-insideHeel*(1-Math.cos(t)),base+insideHeel*(1-Math.sin(t)),.16+Math.sin(t*2)*.265)
 }
 step((inner-insideHeel)*.79,base,.065)
 step(0,base,.055)
 const pos=[],uv=[],indices=[],rings=[]
 for(const {radius,y,edge,flare} of stations){
   const level=[]
   for(let i=0;i<(radius===0?1:n);i++){
    const a=i*TAU/n
    const u=Math.acos(clamp(side*Math.cos(a),-1,1))
    const nose=Math.exp(-((u/(side>0?.137:.236))**2))*flare
    level.push(pos.length/3)
    pos.push((radius+nose*overhang)*Math.cos(a),y-.023*nose,(radius+.20*nose*overhang)*Math.sin(a))
    uv.push(i/n,edge)
   }
   rings.push(level)
 }
 for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
   const a=rings[j-1],b=rings[j],next=(i+1)%n
   if(a.length===1)indices.push(a[0],b[i],b[next])
   else if(b.length===1)indices.push(a[i],b[0],a[next])
   else indices.push(a[i],b[i],a[next],b[i],b[next],a[next])
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(indices);g.computeVertexNormals()
 return g
}
export function addVessel(parent,spec){
 const profile=vesselGeometry(spec)
 for(const back of [true,false]){
  const o=new T.Mesh(profile,glass('borosilicate',back))
  o.name=back?'Inner reflections':'Borosilicate • rolled rim and rounded foot'
  o.renderOrder=back?4:16
  parent.add(o)
 }
}
function dynamic(parent,n,idx,material,order,name){
 const g=new T.BufferGeometry()
 const position=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage)
 g.setAttribute('position',position);g.setIndex(idx)
 const m=new T.Mesh(g,material);m.name=name;m.renderOrder=order;m.frustumCulled=false
 parent.add(m)
 return {m,g,position,flush(){position.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere()}}
}
function stripIndex(n,rows){
 const idx=[]
 for(let row=0;row<rows-1;row++)for(let i=0;i<n;i++){
  const a=row*n+i,b=row*n+(i+1)%n
  idx.push(a,a+n,b,b,a+n,b+n)
 }
 return idx
}
// Each annulus is an actual surface. When tilted, heights follow world gravity and
// the wet part of the disk is clipped at the low edge of the glass floor.
export function contents(parent,{r,base,wall,heel,side}){
 const R=r-wall-.006,floor=base+.004,rounded=heel*.695
 const n=92, rows=side===1?26:7
 const ca=Array.from({length:n},(_,i)=>Math.cos(TAU*i/n)),sa=Array.from({length:n},(_,i)=>Math.sin(TAU*i/n))
 const wallSurf=dynamic(parent,n*6,stripIndex(n,6),glass('liquid'),8,'Water • curved lower wall')
 const surface=dynamic(parent,n*rows,stripIndex(n,rows),glass('liquid'),12,'Water • free surface')
 const edgeMaterial=unlit(0xede6ff,{transparent:true,opacity:.722,depthWrite:false,side:T.DoubleSide})
 const edge=dynamic(parent,n*2,stripIndex(n,2),edgeMaterial,14,'Meniscus')
 let lastY=-100,lastTilt=-100,lastWave=false
 return function fill(y,slope=0,wave=null){
   if(y===lastY&&slope===lastTilt&&!wave&&!lastWave)return
   lastY=y;lastTilt=slope;lastWave=!!wave
   const cutoff=slope>.001?Math.min(R,(y-floor)/slope):R
   for(let i=0;i<n;i++){
     const c=ca[i],s=sa[i]
     for(let j=0;j<=4;j++){
       const a=j*PI/8,rv=R-rounded*(1-Math.sin(a))
       wallSurf.position.setXYZ(j*n+i,c*rv,Math.max(floor,Math.min(y-c*rv*slope,floor+rounded*(1-Math.cos(a)))),s*rv)
     }
     wallSurf.position.setXYZ(n*5+i,R*c,Math.max(floor,y-R*c*slope+.017),R*s)
     for(let j=0;j<rows;j++){
       const f=1-j/(rows-1), rr=f*R
       const x=Math.min(c*rr,cutoff),z=s*rr
       const rim=.017*Math.pow(f,16)*clamp((y-x*slope-floor)*20,0,1)
       let top=y-x*slope+rim
       if(wave){
         const d=Math.hypot(x-wave.x,z-wave.z)
         const strength=wave.strength*clamp((R-rr)*4,0,1)
         top+=strength*(.024*Math.cos(22*d-15*wave.time)*Math.exp(-1.85*d)-.048*Math.exp(-46*d*d))
       }
       surface.position.setXYZ(j*n+i,x,top,z)
       if(!j){
         edge.position.setXYZ(i,x,top-.013,z)
         edge.position.setXYZ(i+n,x,top+.003,z)
       }
     }
   }
   wallSurf.flush();surface.flush();edge.flush()
 }
}
