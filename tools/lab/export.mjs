import {createRequire} from 'node:module'
import {mkdir,writeFile} from 'node:fs/promises'
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {buildBench} from '../../js/lab/bench.js'
// The editing copy shows my setup at 5.5 V: the site's model gives 0.139 A there.
const defaults=()=>({v:5.5,limit:10,off:false,enhanced:false,ml:500,gap:38})
const predict=(s)=>({v:s.v,amps:.139,watts:s.v*.139,cc:false})
const require=createRequire(import.meta.url)
const {Canvas,createCanvas}=require('@napi-rs/canvas')
const validator=require('gltf-validator')
globalThis.HTMLCanvasElement=Canvas
globalThis.document={createElement:()=>{const c=createCanvas(1,1);Object.defineProperty(c,"data",{value:undefined});return c}}
globalThis.FileReader=class{
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.()}
}
const rig=buildBench(),s=defaults()
rig.set(s,predict(s),true)
rig.update(1.38,.02,.22)
const root=rig.scene
const palette={
  borosilicate:[0xbcb5ed,.16],jet:[0xb5daff,.5],tube: [0xb2abff,.206],rim:[0xedeaff,.675],vessel:[0xc8bcff,.123],liquid:[0x7661ee,.53],bubble:[0xe4f5ff,.63]
}
const swaps={}
for(const k in palette){
 const [color,opacity]=palette[k]
 swaps[k]=new T.MeshStandardMaterial({color,roughness:.135,metalness:.12,transparent:true,opacity,depthWrite:false,side:T.DoubleSide})
 swaps[k].name=k
}
const replace=[]
root.traverse(o=>{
 if(!o.isMesh)return
 if(o.material.userData.rear||!o.visible||o.isInstancedMesh&&!o.count){o.visible=false;return}
 if(o.material.isShaderMaterial)o.material=swaps[o.material.userData.kind]
 if(o.isInstancedMesh)replace.push(o)
})
// Plain nodes keep the file usable in editors without EXT_mesh_gpu_instancing.
for(const o of replace){
 const gas=new T.Group();gas.name='Bubbles'
 for(let j=0;j<o.count;j++){
   const a=new T.Mesh(o.geometry,o.material),m=new T.Matrix4()
   o.getMatrixAt(j,m);m.decompose(a.position,a.quaternion,a.scale)
   if(a.scale.x>.001)gas.add(a)
 }
 o.parent.add(gas);o.parent.remove(o)
}
root.scale.setScalar(.034)
root.updateMatrixWorld(true)
const bytes=new Uint8Array(await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true,maxTextureSize:1536,trs:true}))
const name='Hydrogen-Cell.glb'
await mkdir('model',{recursive:true})
await writeFile('model/'+name,bytes)
const {issues,info}=await validator.validateBytes(bytes,{uri:name,maxIssues:999})
console.log(name,bytes.length,info.totalTriangleCount,'triangles',issues.numErrors,'errors',issues.numWarnings,'warnings')
if(issues.numErrors||issues.numWarnings)console.log(issues.messages.filter(m=>m.severity<=1).slice(0,4))
if(issues.numErrors)process.exitCode=1
