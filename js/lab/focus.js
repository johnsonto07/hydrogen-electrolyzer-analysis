import * as T from 'three'

// Keep the lead bubble sharp while the lens pulls focus onto the rest of the scene.
// The small render target exists only during the first part of the pullback.
export function focusPull(renderer,scene,camera,bubble) {
 const front=new T.Scene()
 front.add(bubble)
 let behind
 const screen=new T.Scene()
 const flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const uni={plate:{value:null},radius:{value:new T.Vector2()},mist:{value:0}}
 const filter=new T.ShaderMaterial({
   uniforms:uni,depthWrite:false,depthTest:false,
   vertexShader:`varying vec2 vUv;
   void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
     varying vec2 vUv;uniform sampler2D plate;uniform vec2 radius;uniform float mist;
     void main(){
       vec4 c=texture2D(plate,vUv)*.13;
       vec2 v=vec2(1.,0.);
       for(int i=1;i<=12;i++){
         v=mat2(-.73737,.67549,-.67549,-.73737)*v;
         c+=.0725*texture2D(plate,vUv+v*radius*sqrt(float(i)/12.));
       }
       // Render targets contain premultiplied linear samples. Keep the studio visible at the edges.
       vec3 air=mix(vec3(.012,.006,.03),vec3(.116,.060,.254),1.-smoothstep(0.,.62,length(vUv-.5)));
       vec3 color=c.rgb+(1.-c.a)*air;
       vec3 lilac=mix(vec3(.26,.16,.57),vec3(.138,.085,.29),smoothstep(.58,.99,vUv.x));
       float weight=smoothstep(.0,.25,mist);
       float opacity=mix(c.a,1.,weight);
       vec3 clearColor=c.rgb/max(c.a,.001);
       gl_FragColor=vec4(mix(clearColor,mix(color,lilac,mist*.695),weight),opacity);
       #include <colorspace_fragment>
       gl_FragColor.rgb*=gl_FragColor.a;
     }`
 })
 screen.add(new T.Mesh(new T.PlaneGeometry(2,2),filter))
 const drawing=new T.Vector2()
 function release(){if(behind){behind.dispose();behind=null;uni.plate.value=null}}
 return u=>{
   if(u>=.43){release();renderer.render(scene,camera)}
   else{
     renderer.getDrawingBufferSize(drawing)
     const scale=Math.min(1,1152/Math.max(drawing.x,drawing.y))
     const width=Math.max(2,Math.round(drawing.x*scale)),height=Math.max(2,Math.round(drawing.y*scale))
     if(!behind){behind=new T.WebGLRenderTarget(width,height);uni.plate.value=behind.texture}
     else if(behind.width!==width||behind.height!==height)behind.setSize(width,height)
     const soft=1-T.MathUtils.smoothstep(u,.01,.427)
     uni.radius.value.set(.014*soft*height/width,.014*soft)
     uni.mist.value=soft
     renderer.setRenderTarget(behind)
     renderer.render(scene,camera)
     renderer.setRenderTarget(null)
     renderer.render(screen,flat)
   }
   if(bubble.visible){
     renderer.autoClear=false;renderer.clearDepth();renderer.render(front,camera);renderer.autoClear=true
   }
 }
}
