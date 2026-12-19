// The kit's clearance check, run on the site's bench (js/lab). The bench takes a
// plain state and meter reading; the current here is the site's model value at
// 5.5 V, though nothing below depends on it.
import assert from 'node:assert/strict'
import {POUR_MS} from '../../js/lab/timing.js'
import {createRequire} from 'node:module'
import * as T from 'three'
import {buildBench} from '../../js/lab/bench.js'
const defaults=()=>({v:5.5,limit:10,off:false,enhanced:false,ml:500,gap:38})
const predict=(s)=>({v:s.v,amps:.139,watts:s.v*.139,cc:false})
const require=createRequire(import.meta.url)
const {createCanvas}=require('@napi-rs/canvas')
globalThis.document={createElement:()=>createCanvas(2,2)}
const rig=buildBench(),s=defaults()
rig.set(s,predict(s),true)
const reserve=rig.groups.water,outer=reserve.getObjectByName('Borosilicate • rolled rim and rounded foot')
const skin=outer.geometry.attributes.position,v=new T.Vector3()
let mins={cell:[99],tube:[99],ground:[99],stream:[99],clip:[99],wire:[99]}
function update(k,m,p,pt){
 if(m<mins[k][0])mins[k]=[+m.toFixed(5),p,pt.toArray().map(x=>+x.toFixed(3))]
}
for(let i=0;i<=100;i++){
 const p=i*.01
 rig.update(p*POUR_MS*.001,.02,0,{progress:p,kind:'water',startMl:500})
 rig.scene.updateMatrixWorld(true)
 for(let j=0;j<skin.count;j+=2){
   v.fromBufferAttribute(skin,j).applyMatrix4(outer.matrixWorld)
   update('ground',v.y,p,v)
   const a=Math.atan2(v.z,v.x)
   const nose=.178*Math.exp(-((a/.137)**2))
   update('cell',Math.max(v.y-3.504,Math.hypot(v.x,v.z)-1.54-nose),p,v)
   for(let side of [-1,1]){
     for(let gap of [24,38,48]){
       const tilt=side===-1?.119:Math.min(.119,Math.max(.039,.119-.005*(gap-38)))
       const x=side<0?-.57:.03*gap-.57
       const offset=x+side*Math.max(0,Math.min(3.809,v.y-.624))*Math.tan(tilt)
       update('tube',Math.max(v.y-4.54,Math.hypot(v.x-offset,v.z)-.342),[p,side,gap],v)
     }
   }
 }
 const jet=rig.scene.getObjectByName('Falling water')
 if(jet.visible&&jet.parent.visible){
   const pos=jet.geometry.attributes.position
   for(let j=0;j<pos.count;j++){
     v.fromBufferAttribute(pos,j)
     update('stream',1.43-Math.hypot(v.x,v.z),p,v)
   }
 }
}
for(let gap=24;gap<=48;gap+=2){
  const st={...s,gap}
  rig.set(st,predict(st));rig.scene.updateMatrixWorld(true)
  for(let item of ['Red alligator clip','Black alligator clip','Black return lead','Red supply lead']){
    rig.scene.getObjectByName(item).traverse(o=>{
      if(!o.geometry)return
      let key=item.includes('clip')?'clip':'wire'
      const pos=o.geometry.attributes.position
      for(let j=0;j<pos.count;j++){
        v.fromBufferAttribute(pos,j).applyMatrix4(o.matrixWorld)
        const d=Math.hypot(v.x,v.z)
        if(key==='wire'&&(v.y>3.55||d>1.48))continue
        const radius=1.434-.158+Math.sqrt(.158**2-Math.max(0,.307-Math.max(.149,v.y))**2)
        update(key,Math.min(radius-d,v.y-.149),[gap,item],v)
      }
    })
  }
}
// the improved setup: upright tubes at the fixed 46 mm spacing, 900 mL
{
  const st={...s,enhanced:true,ml:900,gap:46}
  rig.set(st,predict(st),true);rig.scene.updateMatrixWorld(true)
  for(let item of ['Red alligator clip','Black alligator clip','Black return lead','Red supply lead']){
    rig.scene.getObjectByName(item).traverse(o=>{
      if(!o.geometry)return
      let key=item.includes('clip')?'clip':'wire'
      const pos=o.geometry.attributes.position
      for(let j=0;j<pos.count;j++){
        v.fromBufferAttribute(pos,j).applyMatrix4(o.matrixWorld)
        const d=Math.hypot(v.x,v.z)
        if(key==='wire'&&(v.y>3.55||d>1.48))continue
        const radius=1.434-.158+Math.sqrt(.158**2-Math.max(0,.307-Math.max(.149,v.y))**2)
        update(key,Math.min(radius-d,v.y-.149),['improved',item],v)
      }
    })
  }
}
for(const [part,[minimum,sample,position]] of Object.entries(mins)){
 assert(minimum>0&&minimum<99, 'Check '+part+' at '+sample+' and '+position+' (margin '+minimum+')')
}
console.log('Checked the pour trajectory at 101 positions and lead clearances at all 13 rod spacings and in the improved setup.')
