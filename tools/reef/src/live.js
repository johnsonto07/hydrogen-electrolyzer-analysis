// GPU renderer. One skinned GLB for each species, cloned skeletons for the school.
import {
  WebGLRenderer, Scene, OrthographicCamera, DirectionalLight, HemisphereLight,
  AnimationMixer, SRGBColorSpace, Texture, Vector2, Vector4
} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'

const caustics = `
varying vec3 vRest;
uniform float reefClock;
uniform float sharkSkin;
uniform float animalHaze;
uniform float visibilityInWater;
uniform sampler2D coralMask;
uniform vec2 viewSize;
uniform vec4 reefBounds;
vec2 randomCell(vec2 c) {
  vec2 h=vec2(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)));
  return fract(sin(h)*43758.5453);
}
// Distort a 2D Voronoi pattern in rest space. Keep the highlights mainly on the back.
float pool(vec2 pos, float t){
  pos+=.127*vec2(sin(pos.y*3.3+t)+.35*sin(pos.x*3.9-.92*t),cos(pos.x*2.5-t*.78)+.3*sin(5.2*pos.y+t));
  vec2 cell=floor(pos);
  vec2 offset=fract(pos);
  float d1=6., d2=6.;
  for(int j=-1;j<=1;++j){
    for(int i=-1;i<=1;++i){
      vec2 n=vec2(float(i),float(j));
      vec2 rnd=randomCell(cell+n);
      vec2 a=n+.5+.33*sin(6.283*rnd + .76*t)-offset;
      float d=dot(a,a);
      d2=min(d2,max(d1,d)); d1=min(d,d1);
    }
  }
  float dd=sqrt(d2)-sqrt(d1);
  return exp(-dd*21.)*.8+.33*exp(-dd*6.);
}
`
const sheen = `
  vec3 N=normalize(normal);
  float rim=1.-clamp(N.z,0.,1.);
  float up=clamp(N.y*.75+.33,0.,1.);
  float clock=reefClock*.72;
  vec2 point=vec2(vRest.x, vRest.z*.91-vRest.y*.81);
  float crest=smoothstep(-.018,.065,vRest.y)*.74+.26*up;
  if(sharkSkin>.5){
    float w=pool(point*vec2(7.8,8.1)+vec2(.22*clock, .113*clock),clock);
    vec3 ray=vec3(.12,.96,1.55)*w+vec3(.8,1.,1.)*w*w*w;
    outgoingLight+=ray*crest*(.55+.6*up);
  }
  outgoingLight+=mix(vec3(.12,.11,.17),vec3(.24,.94,1.30),up)*pow(rim,3.)*(.59+.48*sharkSkin);
  vec2 screenPoint=vec2(gl_FragCoord.x,viewSize.y-gl_FragCoord.y);
  vec2 bottomUV=(screenPoint-reefBounds.xy)/reefBounds.zw;
  if(bottomUV.x>=0. && bottomUV.x<=1. && bottomUV.y>=0. && bottomUV.y<=1. && texture2D(coralMask,bottomUV).a>.48) discard;
  vec3 waterTint=mix(vec3(.004,.067,.455),vec3(.015,.255,.68),smoothstep(.22,.94,bottomUV.x));
  outgoingLight=mix(outgoingLight*(1.-.38*animalHaze),waterTint,animalHaze);
`
export async function setup(canvas, creatures, root, context, reefs) {
 const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true,powerPreference:'low-power'})
 renderer.outputColorSpace=SRGBColorSpace
 renderer.setClearColor(0,0)
 const scene=new Scene()
 const camera=new OrthographicCamera(-1,1,1,-1,1,10000)
 camera.position.z=5000
 const sun=(color,power,x,y,z)=>{
   const light=new DirectionalLight(color,power)
   light.position.set(x,y,z)
   scene.add(light)
 }
 scene.add(new HemisphereLight(0xcbedff,0xdddfff,1.84))
 sun(0xffffff,1.38,-1,1.3,2)
 sun(0x72f6ff,3.85,.44,1.28,-.82)
 sun(0xffdadb,.46,-.07,-.5,.49)
 const time={value:0}
 const viewSize=new Vector2(),nearBounds=new Vector4(),middleBounds=new Vector4()
 const masks=reefs.map(img=>{
   const tex=new Texture(img)
   tex.flipY=false;tex.needsUpdate=true
   return tex
 })
 const loader=new GLTFLoader()
 const library={}
 const list=[...new Set(creatures.map(c=>c.name))]
 await Promise.all(list.map(async name=>{
   const item=await loader.loadAsync(root+name+'.glb')
   library[name]=item
 }))
 for(const c of creatures){
   const data=library[c.name],model=clone(data.scene)
   model.traverse(node=>{
    if(!node.isMesh)return
    node.frustumCulled=false
    node.material=node.material.clone()
    c.hazeUniform={value:c.haze||0}
    c.factorUniform={value:1}
    node.material.transparent=true
    node.material.forceSinglePass=true
    node.material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{reefClock:time,sharkSkin:{value:c.kind===0?1:0},animalHaze:c.hazeUniform,visibilityInWater:c.factorUniform,coralMask:{value:masks[c.front?1:0]},viewSize:{value:viewSize},reefBounds:{value:c.front?nearBounds:middleBounds}})
      shader.vertexShader='varying vec3 vRest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRest=position;')
      shader.fragmentShader=caustics+shader.fragmentShader.replace('#include <opaque_fragment>',sheen+'\n#include <opaque_fragment>\ngl_FragColor.a*=visibilityInWater;')
    }
    node.material.customProgramCacheKey=()=> 'caustics-1'
   })
   c.model=model
   c.mixer=new AnimationMixer(model)
   c.mixer.clipAction(data.animations[0]).play()
   scene.add(model)
 }
 let w,h
 return {
   resize(W,H,ratio){
     w=W;h=H;renderer.setPixelRatio(ratio);renderer.setSize(W,H,false)
     camera.left=-W/2;camera.right=W/2;camera.top=H/2;camera.bottom=-H/2;camera.updateProjectionMatrix()
   },
   draw(t,rect){
     time.value=t
     renderer.getDrawingBufferSize(viewSize)
     const rx=viewSize.x/w,ry=viewSize.y/h
     const bounds=(v,r)=>r.passed?v.set(w*rx*3,h*ry*3,w*rx,h*ry):v.set(r.left*rx,r.top*ry,r.width*rx,r.height*ry)
     bounds(nearBounds,rect.near||rect)
     bounds(middleBounds,rect.middle||rect)
     for(const c of creatures){
       const model=c.model
       model.visible=c.inView
       if(!model.visible)continue
       c.hazeUniform.value=c.haze
       c.factorUniform.value=c.visibility??1
       c.mixer.setTime(c.swimTime)
       model.scale.setScalar(c.length)
       model.position.set(c.x-w/2,h/2-c.y,c.z)
       model.rotation.set(c.roll,c.yaw,c.pitch,'YZX')
     }
     renderer.render(scene,camera)
   },
   dispose(){
    for(const c of creatures){
     c.model.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose();o.skeleton?.dispose()}})
     c.mixer.stopAllAction()
    }
    masks.forEach(m=>m.dispose())
    renderer.dispose()
   }
 }
}
