import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {paint} from './finish.js'
// Each clip is built around a steel pivot. The local X axis points away from
// the teeth, along the handles and into the insulated end of the lead.
export function makeClip(parent,pole){
 const g=new T.Group()
 g.name=(pole<0?'Black':'Red')+' alligator clip'
 parent.add(g)
 const shell=paint(pole<0?0x171524:0xdb2517,.335,.07)
 const steel=paint(0xe0dce3,.24,.49)
 const pin=paint(0x555463,.26,.46)
 const edge=paint(0xf0edff,.205,.36)
 const buckets=new Map()
 function add(mat,geo,x,y,z,rz=0,rx=0,ry=0){
   if(geo.index)geo=geo.toNonIndexed()
   geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z)
   if(!buckets.has(mat))buckets.set(mat,[])
   buckets.get(mat).push(geo)
 }
 function plate(mat,path,depth,offset,bevel=.005){
   const shape=new T.Shape(path.map(p=>new T.Vector2(...p)))
   const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2})
   add(mat,geo,0,0,offset-depth/2)
 }
 function pinDisc(mat,r,len,x,y,z){add(mat,new T.CylinderGeometry(r,r,len,24),x,y,z,0,Math.PI/2)}
 for(const sign of [-1,1]){
   // Folded metal, upper and lower jaws and individual triangular teeth.
   const profile=[[-.109,.122],[-.116,.161],[.029,.172],[.232,.106],[.326,.071],[.394,.093],[.547,.142],[.56,.091],[.345,.015],[.26,.006],[.122,.098]]
   for(let j=5;j>=0;j--)profile.push([-.099+j*.037+.019,.129],[-.099+j*.037,.095])
   plate(steel,profile.map(([x,y])=>[x,sign*y]),.118,0)
   for(const side of [-1,1]){
     plate(steel,[[.106,.123],[.214,-.045],[.31,-.05],[.394,.073],[.225,.097]].map(([x,y])=>[x,y*sign]),.017,(.076+sign*.012)*side)
   }
   add(shell,new RoundedBoxGeometry(.376,.136,.209,2,.043),.512,sign*.104,0,sign*.252)
   add(shell,new RoundedBoxGeometry(.068,.157,.223,2,.027),.373,sign*.078,0,sign*.242)
   pinDisc(edge,.057,.029,.255,0,sign*.114)
   pinDisc(pin,.025,.009,.255,0,sign*.132)
 }
 pinDisc(pin,.066,.221,.255,0,0)
 for(let j=0;j<5;j++)add(pin,new T.TorusGeometry(.058,.011,6,16),.28,0,-.047+j*.023)
 // Tapered cable boot and molded grip ribs.
 add(shell,new T.CylinderGeometry(.125,.076,.192,22),.673,0,0,Math.PI/2)
 for(let i=0;i<3;i++)add(shell,new T.CylinderGeometry(.099-i*.009,.099-i*.009,.032,22),.706+.037*i,0,0,Math.PI/2)
 for(const [m,geos] of buckets){
   const o=new T.Mesh(mergeGeometries(geos),m)
   o.name=m===shell?'Insulated boot and handles':m===steel?'Serrated jaws':'Hinge hardware'
   g.add(o)
 }
 return g
}
export function seatClip(node,pole,x,raised){
 const direction=raised?.99:Math.min(.694,Math.max(.245,1.682-1.72*Math.abs(x)))
 node.position.set(0,raised?4.741:.403,0)
 node.scale.setScalar(raised?.90:1)
 node.rotation.set(-pole*.721,-Math.acos(pole*direction),raised?.055:-.035,'YZX')
 node.updateMatrix()
 return u=>new T.Vector3(u,0,0).applyMatrix4(node.matrix).add(new T.Vector3(x,0,0)).toArray()
}
