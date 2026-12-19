import {makeClip,seatClip} from './clips.js'
import {addVessel,contents,reserveSpec,cellSpec} from './glassware.js'
import {createPour} from './pour.js'
import {transfer} from './timing.js'
import {dialNames,limitMax} from './dials.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {ink,glass,sticker,paint,unlit,drawMeter,textTexture,graduation,pouchArt} from './finish.js'
import {clamp} from './util.js'
const pi=Math.PI, tau=pi*2
// The improved setup's holder spaces the rods 46 mm apart (physics.js IMPROVED):
// at 0.03 scene units per mm, each sits 0.69 from the centre.
export const ROD_X_IMPROVED=.69
const vec=(x,y,z)=>new T.Vector3(x,y,z)
export function buildBench(){
 const scene=new T.Group();scene.name='Water electrolysis • Johnson To'
 const groups={},hotspots=[],tubes=[],knobs=[],wires=[]
 function group(parent,name,x=0,y=0,z=0,id){
   const g=new T.Group();g.position.set(x,y,z);g.name=name;parent.add(g)
   if(id){groups[id]=g;g.userData.id=id;hotspots.push(g)}
   return g
 }
 function mesh(p,geo,mat,x=0,y=0,z=0,order=0){
   const o=new T.Mesh(geo,mat);p.add(o);o.position.set(x,y,z);o.renderOrder=order;return o
 }
 function box(p,mat,w,h,d,x,y,z,r=.025){return mesh(p,r>0?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w*.499,h*.499,d*.499)):new T.BoxGeometry(w,h,d),mat,x,y,z)}
 function cyl(p,m,r,h,x=0,y=0,z=0,n=48){return mesh(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z)}
 function bolt(p,m,r,h,x,y,z){const o=cyl(p,m,r,h,x,y,z);o.rotation.x=pi*.5;return o}
 function ring(p,m,r,t,y,order=0,x=0,z=0){
   const o=mesh(p,new T.TorusGeometry(r,t,10,80),m,x,y,z,order);o.rotation.x=pi/2;return o
 }
 function plane(p,m,w,h,x,y,z,order=0){return mesh(p,new T.PlaneGeometry(w,h),m,x,y,z,order)}
 function decal(p,map,w,h,x,y,z){return plane(p,sticker(map),w,h,x,y,z,32)}
 function wire(p,m,path,r=.04,steps=64,order=0){
   const curve=new T.CatmullRomCurve3(path.map(pt=>vec(...pt)))
   return mesh(p,new T.TubeGeometry(curve,steps,r,10,false),m,0,0,0,order)
 }
 const black=paint(0x191525,.52), rubber=paint(0x100e19,.37), dark=paint(0x242132,.44),metal=paint(0x8d8c9e,.25,.53), silver=paint(0xddd9ed,.22,.45)
 const white=paint(0xece7ff,.28,.09),red=paint(0xef2718,.29),redLead=paint(0xd82618,.30),graphite=paint(0x292534,.67)
 const rim=glass('rim'),liquid=glass('liquid'), shine=unlit(0xf3ebff,{transparent:true,opacity:.68,depthWrite:false})
 const shadowMap=ink(256,256,c=>{
  const g=c.createRadialGradient(128,128,0,128,128,128)
  g.addColorStop(0,'#fff');g.addColorStop(.43,'#ffffffb0');g.addColorStop(.79,'#ffffff29');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,256,256)
 })
 const table=group(scene,'Obsidian bench')
 function shade(p,x,z,w,d,opacity=.85,color=0x060314,y=.01,order=1){
  const q=plane(p,unlit(color,{map:shadowMap,transparent:true,depthWrite:false,opacity}),w,d,x,y,z,order);q.rotation.x=-pi/2
  return q
 }
 const basalt=ink(1024,1024,(c,w,h)=>{
   let s=917; const rand=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
   const a=c.createImageData(w,h)
   for(let i=0;i<a.data.length;i+=4){const b=rand()*8+rand()*2;a.data.set([19+b,13+b,33+b,255],i)}
   c.putImageData(a,0,0)
   const g=c.createRadialGradient(505,580,0,512,570,497)
   g.addColorStop(0,'#9475ef4c');g.addColorStop(.48,'#7762b427');g.addColorStop(1,'#1d123000')
   c.fillStyle=g;c.fillRect(0,0,w,h)
 })
 const top=cyl(table,paint(0xffffff,.59,.17,{map:basalt}),8.2,.24,0,-.124,-.5,128);top.name='Satin work surface'
 ring(table,paint(0x66548c,.33,.43),8.165,.044,-.062,0,0,-.5)
 shade(table,-3.4,-.3,5.4,5,.97);shade(table,-3.45,.26,4.35,3.8,.99)
 shade(table,0,0,5.4,4.15,.82)
 shade(table,.1,.53,3.91,3.4,.7,0x6858ec,.017,2)
 shade(table,0,1.04,3.4,1.38,.55,0x9984ff,.02,2)
 const bagShade=shade(table,3.792,-.83,3.22,2.08,.965)
 shade(table,-3.7,1.64,2.2,1.85,.13,0xfa3c52)
 // Bench supply
 const ps=group(scene,'DC bench power supply',-3.52,.12,-.57,'supply')
 ps.rotation.y=-.078
 // Full-height chassis, two banks of independent controls, non-slip feet.
 const chassisH=4.24
 for(let x of [-.938,.938])for(let z of [-1.05,1.05])cyl(ps,rubber,.147,.15,x,-.045,z)
 box(ps,paint(0x373249,.34,.23),2.38,chassisH,3,0,chassisH*.5,0,.112)
 box(ps,paint(0x716986,.38,.42),2.364,chassisH,.20,0,chassisH*.5,1.486,.092)
 box(ps,dark,2.3,chassisH-.072,.097,0,chassisH*.5,1.558,.08)
 box(ps,black,2.308,chassisH-.084,.16,0,chassisH*.5,-1.47,.071)
 const ventMetal=paint(0x100f1e,.75)
 for(const side of [-1,1]){
   const slots=[]
   for(let row=0;row<19;row++){
     const geo=new RoundedBoxGeometry(.024,.055,1.59,1,.012)
     geo.translate(side*1.187,1.436+row*.119,.264);slots.push(geo)
   }
   mesh(ps,mergeGeometries(slots),ventMetal)
   for(let y of [.28,3.94])for(let z of [-1.17,1.23]){
     const screw=cyl(ps,metal,.041,.021,side*1.192,y,z,18);screw.rotation.z=pi/2
   }
 }
 box(ps,black,2.125,1.397,.105,0,3.254,1.623,.049)
 const meter=ink(768,512)
 plane(ps,unlit(0xffffff,{map:meter}),2.041,1.29,0,3.258,1.68).name='Digital meter'
 decal(ps,textTexture(1024,88,[['DC   POWER   SUPPLY',512,44,49,'#e6e1f0']]),2.15,.18,0,4.047,1.615)
 const dialMap=ink(256,256,c=>{
  c.translate(128,128)
  for(let i=-16;i<=16;i++){
    c.save();c.rotate(i*.151);c.fillStyle='#eee8ff';c.fillRect(-1.8,-126,3.6,i%4===0?24:13);c.restore()
  }
 })
 const barrel=paint(0x3a3649,.31,.34)
 const ridges=[]
 for(let j=0;j<40;j++){
   const geo=new T.BoxGeometry(.016,.026,.165)
   geo.translate(0,.257,.202);geo.rotateZ(j*tau/40);ridges.push(geo.toNonIndexed())
 }
 const fluting=mergeGeometries(ridges)
 const pointerPaint=unlit(0xfffcff)
 for(const [i,id] of dialNames.entries()){
   const fine=i%2===1,amp=i>=2
   const caption=(amp?'A':'V')+' · '+(fine?'FINE':'COARSE')
   const g=group(ps,(fine?'Fine ':'Coarse ')+(amp?'current limit':'voltage'),fine?.519:-.519,amp?1.253:2.15,1.616,id)
   decal(g,dialMap,.777,.777,0,0,.004)
   bolt(g,metal,.282,.098,0,0,.06)
   bolt(g,rubber,.261,.204,0,0,.194)
   mesh(g,fluting,barrel)
   bolt(g,barrel,.242,.037,0,0,.309)
   bolt(g,black,.206,.018,0,0,.336)
   const knob=group(g,'Pointer',0,0,.351)
   box(knob,pointerPaint,.024,.165,.012,0,.145,0,.005)
   knobs.push(knob)
   decal(g,textTexture(512,96,[[caption,256,48,61,amp?'#c6c1f7':'#f5f0ff',700]]),.839,.16,0,-.414,0)
 }
 const power=group(ps,'Power switch',-.820,.398,1.639,'power')
 box(power,rubber,.459,.36,.12,0,0,0,.043)
 const powerFace=unlit(0x56edac)
 box(power,powerFace,.332,.26,.123,0,0,.062,.038)
 decal(power,textTexture(128,112,[['I',64,56,72,'#1d4545']]),.26,.224,0,0,.126)
 decal(power,textTexture(256,68,[['POWER',128,34,42]]),.49,.129,0,-.255,-.018)
 const ground=[-.18,.327,.832]
 for(let i=0;i<3;i++){
   const x=ground[i],m=[rubber,paint(0x5e815f),red][i]
   bolt(ps,rubber,.19,.07,x,.414,1.642)
   bolt(ps,metal,.158,.092,x,.414,1.69)
   bolt(ps,m,.137,.165,x,.414,1.79)
   bolt(ps,i===1?rubber:m,.082,i===1?.013:.21,x,.414,1.904)
   decal(ps,textTexture(128,72,[[['−','⏚','+'][i],64,35,61]]),.32,.15,x,.685,1.613)
 }
 // Glassware and graduations
 function shell(p,rad,h,base,kind,layer){
   const geo=new T.CylinderGeometry(rad,rad,h,96,1,true)
   mesh(p,geo,glass(kind,true),0,base+h/2,0,layer)
   mesh(p,geo,glass(kind),0,base+h/2,0,layer+7)
   ring(p,rim,rad,rad*.018+.006,base+h,layer+8)
   ring(p,shine,rad,.0047,base+h+.016,layer+9)
   ring(p,rim,rad-.014,rad*.025+.005,base+.016,layer+4)
 }
 function marks(p,r,h,base,kind,angle,span,order){
   return mesh(p,new T.CylinderGeometry(r+.009,r+.009,h,44,1,true,angle-span/2,span),sticker(graduation(kind)),0,base+h/2,0,order)
 }
 function pitcher(p,spec,type){
   addVessel(p,spec)
   const scale=marks(p,spec.r,spec.h*.961,.046,type,type==='cell'?-.725:-.606,1.02,24)
   if(type==='cell')scale.name='Cell graduations'
   return contents(p,spec)
 }
 const cell=group(scene,'1000 mL borosilicate cell',0,0,0,'cell')
 const fill=pitcher(cell,cellSpec,'cell')
 const reserve=group(scene,'Water • add 100 mL',2.405,0,.59,'water')
 const fillReserve=pitcher(reserve,reserveSpec,'reserve')
 const glassShadow=shade(table,2.41,.59,2.47,2.25,.95)
 const smallHalo=shade(table,2.41,.64,1.74,1.64,.52,0x8676fb,.021,2)
 // Pouch is a folded, gusseted mesh. Separate crimp bands, seams and printed front.
 const bag=group(scene,'Sodium bicarbonate',3.747,.026,-.909,'soda');bag.rotation.y=-.235
 function makeBag(side){
  const geom=new T.PlaneGeometry(1.978,2.743,44,46)
  const pos=geom.attributes.position
  for(let j=0;j<pos.count;j++){
    let x=pos.getX(j),v=pos.getY(j)/2.743+.5
    const edge=Math.pow(Math.max(0,1-x*x),.47), h=Math.min(1,(1-v)*9)
    let z=side*(.026+edge*(.428+.1*Math.sin((v+.16)*pi))*Math.pow(Math.max(0,1-v**5),.78)*h)
    z+=.018*Math.sin(x*21+v*6)*(.6+x*x)+.026*Math.sin(v*5+x*4)
    pos.setXYZ(j,x*(.945+.031*Math.cos(7*v)+.013*Math.cos(16*v)),v*2.743+.019*Math.sin(x*4)*v,z)
  }
  geom.computeVertexNormals()
  const material=paint(0xffffff,.61,0,{map:side===1?pouchArt():null,side:T.DoubleSide})
  mesh(bag,geom,material)
 }
 makeBag(1);makeBag(-1)
 for(const i of [-1,1])wire(bag,white,Array.from({length:17},(_,j)=>[i*.984*(.945+.031*Math.cos(7*j/16)+.013*Math.cos(j)),j*2.743/16,.008]),.017,32)
 const scoop=group(scene,'One gram measuring spoon',2.22,.105,1.971,'spoon')
 scoop.rotation.y=-.19
 const bowl=mesh(scoop,new T.SphereGeometry(.273,38,14,0,tau,pi/2,pi/2),paint(0xede5ff,.32,.06,{side:T.DoubleSide}))
 bowl.scale.set(1.22,.419,.87);bowl.position.y=.022
 const edge=ring(scoop,white,.267,.024,.022);edge.scale.set(1.22,.87,1)
 const powder=mesh(scoop,new T.SphereGeometry(.234,30,12),unlit(0xfdfaff),0,.028);powder.scale.set(1.25,.287,.91)
 box(scoop,white,1.695,.064,.173,1.098,.032,0,.032)
 const spoonShade=shade(table,2.918,2.112,3.13,.72,.9);spoonShade.rotation.order='YXZ';spoonShade.rotation.y=-.19
 const rig=group(scene,'Fixed holder and contacts',0,0,0,'holder')
 const indigo=paint(0x6845da,.36,.28)
 box(rig,metal,3.32,.119,.29,0,3.59,-.65,.051)
 for(let s of [-1,1]){
   box(rig,dark,.29,.34,.37,s*1.37,3.47,-.65,.07)
   box(rig,indigo,.44,.17,.78,s*.69,3.59,-.376,.055)
   ring(rig,dark,.328,.065,3.578,0,s*ROD_X_IMPROVED,0)
 }
 rig.visible=false
 const beadGeo=new T.SphereGeometry(1,12,9)
 const beadMat=glass('bubble')
 const iris=new T.InstancedMesh(beadGeo,beadMat,238)
 iris.name='Rising gas';iris.frustumCulled=false;iris.renderOrder=18
 iris.instanceMatrix.setUsage(T.DynamicDrawUsage)
 scene.add(iris)
 const dummy=new T.Object3D()
 const focusBubble=mesh(scene,new T.SphereGeometry(1,48,32),glass('bubble'),0,3,0,29)
 focusBubble.scale.setScalar(.076);focusBubble.visible=false
 for(let s of [-1,1]){
   const neg=s<0
   const id=neg?'cathode':'anode',m=neg?rubber:red
   const rod=group(scene,neg?'Cathode • H₂':'Anode • O₂',s*.57,0,0,id)
   const tube=group(rod,neg?'Inverted hydrogen collector':'Inverted oxygen collector',0,.624,0)
   tube.userData.id=neg?'tubeH2':'tubeO2'
   tube.rotation.z=-s*.119
   shell(tube,.313,3.809,0,'tube',6)
   ring(tube,rim,.307,.036,.020,19)
   const cap=mesh(tube,new T.SphereGeometry(.313,52,12,0,tau,0,pi/2),glass('tube'),0,3.805,0,14);cap.scale.y=.26
   const ticks=marks(tube,.315,3.561,.162,'tube',.624,1.31,22)
   const ticks50=marks(tube,.315,3.561,.162,'tube50',.624,1.31,22)
   const fluid=mesh(tube,new T.CylinderGeometry(.293,.293,1,48,1,true),glass('tube'),0,1.84,0,9)
   const level=ring(tube,shine,.289,.007,3.737,20)
   // the predicted level during a trial (H₂ tube only)
   const ghost=ring(tube,unlit(0xd9cdea,{transparent:true,opacity:.9,depthWrite:false}),.322,.008,3.737,23);ghost.visible=false
   const funnel=mesh(tube,new T.CylinderGeometry(.293,.501,.288,48,1,true),glass('tube'),0,-.137,0,17)
   const bell=ring(tube,rim,.5,.022,-.282,19)
   cyl(rod,graphite,.091,1.52,0,.948,0)
   cyl(rod,dark,.093,.018,0,1.708,0)
   const clampG=makeClip(rod,s);clampG.userData.id='clips'
   const tall=group(rod,'Raised connection')
   cyl(tall,graphite,.068,2.96,0,3.055,0)
   cyl(tall,black,.352,.184,0,4.452,0)
   cyl(tall,dark,.332,.059,0,4.56,0)
   cyl(tall,metal,.068,.267,0,4.697,0)
   const jack=ps.localToWorld(vec(neg?-.18:.832,.414,2.014))
   const lead=group(scene,neg?'Black return lead':'Red supply lead');lead.userData.id='leads';hotspots.push(lead)
   const route=[jack.toArray(),[jack.x,.498,1.777],[jack.x+.15,.25,2.14],[jack.x+.486,.073,2.344],neg?[-2.774,.058,2.028]:[-1.632,.054,2.206],neg?[-2.173,.268,1.261]:[-1.259,.288,1.654]]
   let last=''
   function connect(x,better){
    const str=x+'-'+better;if(str===last)return;last=str
    const path=neg?[...route,[-1.963,1.35,.492],[-1.89,3.317,.022],[-1.593,3.736,-.309],[-.962,3.834,-.537]]:[...route,[-1.46,1.036,.87],[-1.602,1.764,.17],[-1.59,3.119,-.38],[-1.288,3.701,-.763],[-.535,4.013,-.95],[.267,4.029,-.799]]
    const contact=seatClip(clampG,s,x,better)
    if(better){
      path.push([x+s*1.16,4.17,-.589],[x+s*1.027,4.723,.018],contact(.932),contact(.733))
    }else{
      const anchor=contact(.94)
      path.push([x+s*.018,3.674,-.607],[x+s*.074,2.373,-.531],
         [x+s*.215,1.22,-.464],[s*1.189,.57,-.135],
         [s*Math.min(1.285,Math.abs(anchor[0])+.045),.351,anchor[2]-.195],contact(.879),contact(.737))
    }
    for(let obj of [...lead.children]){
      lead.remove(obj);obj.geometry.dispose()
      if(obj.material.transparent)obj.material.dispose()
    }
    wire(lead,neg?black:redLead,path,.043,134)
    const cableShade=wire(lead,unlit(0x0e0a17,{transparent:true,opacity:.282,depthWrite:false}),
      [...route.slice(1,5),[route[5][0]*.52+route[4][0]*.48,0,route[5][2]*.52+route[4][2]*.48]].map(pt=>[pt[0]+.014,.017,pt[2]+.006]),.042,44,3)
    cableShade.scale.y=.115
   }
   wires.push(connect)
   tubes.push({rod,tube,clampG,tall,funnel,bell,fluid,level,ghost,s,ticks,ticks50})
 }
 // Liquid stream and granular addition are animated in real scene coordinates.
 const pourWater=createPour(scene,reserve,fillReserve,glassShadow,smallHalo)
 const drops=new T.InstancedMesh(beadGeo,unlit(0xfbf7ff),44)
 drops.frustumCulled=false;scene.add(drops)
 let config,current,fillNow=1.76, target=1.76, lastReading='', ripples=[]
 for(let i=0;i<3;i++){const r=ring(cell,unlit(0xdacfff,{transparent:true,depthWrite:false}),.4,.006,1.75,21,.855,.46);ripples.push(r);r.visible=false}
 function set(s,readout,snap=false){
   config={...s};current=readout
   const key=[readout.amps,readout.v,s.v,s.off,readout.cc].join('/')
   if(key!==lastReading){drawMeter(meter,readout.v,readout.amps,readout.watts,!s.off,readout.cc);lastReading=key}
   powerFace.color.set(s.off?0x275144:0x4ffab1)
   knobs[0].rotation.z=2.409-4.818*s.v/6.5
   knobs[1].rotation.z=-tau*(s.v-5.5)
   knobs[2].rotation.z=2.409-4.818*((s.limit??limitMax)/limitMax)
   knobs[3].rotation.z=-tau*((s.limit??limitMax)-limitMax)/.1
   target=.166+.003065*s.ml
   if(snap){fillNow=target;fill(fillNow);if(s.ml===500)pourWater.reset()}
   rig.visible=s.enhanced
   bagShade.visible=bag.visible=scoop.visible=spoonShade.visible=reserve.visible=glassShadow.visible=smallHalo.visible=true
   for(const [i,r] of tubes.entries()){
     r.rod.position.x=s.enhanced?(i===0?-ROD_X_IMPROVED:ROD_X_IMPROVED):i===0?-.57:s.gap*.03-.57
     r.tall.visible=r.funnel.visible=r.bell.visible=s.enhanced
     r.ticks.visible=!s.enhanced;r.ticks50.visible=s.enhanced
     r.tube.rotation.z=s.enhanced?0:-r.s*(i===0?.119:clamp(.119-(s.gap-38)*.005,.039,.119))
     wires[i](r.rod.position.x,s.enhanced)
   }
 }
 function update(t,dt,trial,action){
   const {amps}=current,better=config.enhanced
   const active=action&&action.progress<1
   const water=active&&action.kind==='water',salt=active&&action.kind==='soda'
   const u=active?action.progress:0
   const swing=u=>.5-.5*Math.cos(pi*clamp(u,0,1))
   const carry=swing(u/.39)*(1-swing((u-.635)/.365))
   const pour=swing((u-.348)/.183)*(1-swing((u-.604)/.157))
   const flow=(u-.454)/.21
   if(water)fillNow=.166+.003065*(action.startMl+100*transfer(u))
   else fillNow=target
   const wave=pourWater(water?u:0,fillNow)
   fill(fillNow,0,wave)
   scoop.position.set(2.22-1.39*(salt?carry:0),.105+4.053*(salt?carry:0),1.971-1.17*(salt?carry:0))
   scoop.rotation.x=salt?-1.85*pour:0
   spoonShade.material.opacity=.9*(1-(salt?carry:0))
   powder.visible=!salt||u<.54||u>.87
   drops.count=0
   if(salt)for(let i=0;i<44;i++){
     const f=flow*1.49-(i%13)*.048
     if(f<0||f>1)continue
     dummy.position.set(.827+.14*Math.sin(i*16.923),4.10-(4.12-fillNow)*f*f,.76+.124*Math.cos(i*133.113))
     dummy.scale.setScalar(.011+.008*Math.sin(i));dummy.updateMatrix()
     drops.setMatrixAt(drops.count++,dummy.matrix)
   }
   drops.instanceMatrix.needsUpdate=true
   for(let j=0;j<3;j++){
     const q=(u-.488-j*.077)/.326,r=ripples[j]
     r.visible=salt&&q>0&&q<1
     if(r.visible){r.position.y=fillNow+.026;r.scale.setScalar(q*1.025);r.material.opacity=(1-q)*.845}
   }
   let n=0
   for(const [idx,k] of tubes.entries()){
     const collected=Array.isArray(trial)?trial[idx]||0:(trial||0)/(idx+1)
     const height=heightFor(collected)
     k.level.position.y=height;k.fluid.position.y=height/2;k.fluid.scale.y=height
     const count=amps<.00015?0:Math.round(clamp(64*Math.sqrt(amps/.139),4,146)/(idx+1))
     const tilt=k.tube.rotation.z
     for(let i=0;i<count;i++){
       const seed=i+idx*17, q=(seed*.618034+t*(.195+.109*Math.sin(seed*3.121)+Math.min(.26,amps*.12)))%1
       const y=q*height,r=.034+.185*(.5+.5*Math.cos(seed*1.195))
       const a=seed*7.317+.27*Math.sin(12*q+seed)
       dummy.position.set(k.rod.position.x-Math.sin(tilt)*y+r*Math.cos(a)+.016*Math.sin(seed+18*q),.624+y*Math.cos(tilt),r*Math.sin(a))
       dummy.scale.setScalar((.018+.026*(.5+.5*Math.sin(seed*3.612))**2)*Math.min(1,20*q,22*(1-q)))
       dummy.updateMatrix();iris.setMatrixAt(n++,dummy.matrix)
     }
   }
   iris.count=n;iris.instanceMatrix.needsUpdate=true
 }
 function heightFor(ml){return clamp(3.751-ml/(config?.enhanced?50:30)*3.554,.186,3.751)}
 function setGhost(ml){
   const g=tubes[0].ghost
   g.visible=ml!=null
   if(g.visible)g.position.y=heightFor(ml)
 }
 function focus(t){return vec(-.863-t*.073,3.016+t*.615,.157)}
 const graduationMat=cell.getObjectByName('Cell graduations').material
 const indicator=(i,v)=>tubes[i].tube.localToWorld(v.set(0,3.364,0))
 function cinematic(p,grad=1){
   const alpha=clamp((p-.09)/.28,0,1)
   iris.visible=alpha>0;beadMat.uniforms.visibility.value=alpha
   graduationMat.opacity=T.MathUtils.smoothstep(p,.362,.57)*grad
 }
 return {scene,set,update,focusBubble,focus,hotspots,groups,indicator,cinematic,tubes,heightFor,setGhost,tubeRadius:.313}
}
