import * as T from 'three'

export function ink(w,h,draw) {
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  const ctx=c.getContext('2d')
  draw?.(ctx,w,h)
  const map=new T.CanvasTexture(c)
  map.anisotropy=4
  map.colorSpace=T.SRGBColorSpace
  return map
}
export const paint=(color,roughness=.45,metalness=.1,opts={})=>new T.MeshStandardMaterial({color,roughness,metalness,...opts})
export const unlit=(color,opts={})=>new T.MeshBasicMaterial({color,...opts})
export const sticker=map=>unlit(0xffffff,{map,transparent:true,depthWrite:false,side:T.FrontSide})
export function textTexture(w,h,lines){
  return ink(w,h,(ctx)=>{
    ctx.textAlign='center';ctx.textBaseline='middle'
    for(const [txt,x,y,s,color='#f4edff',weight=600] of lines){
      ctx.font=weight+' '+s+'px Arial, sans-serif';ctx.fillStyle=color
      ctx.fillText(txt,x,y,w*.97)
    }
  })
}

// Softbox reflections in camera space. Independent front/back shells avoid real-time refraction passes.
export function glass(kind='vessel',rear=false){
  const gas=kind==='bubble', wet=kind==='liquid', tube=kind==='tube', solid=kind==='rim'
  const mat=new T.ShaderMaterial({
    side:rear?T.BackSide:T.FrontSide, transparent:true,depthWrite:false,
    uniforms:{visibility:{value:1},mode:{value:kind==='borosilicate'?5:kind==='jet'?6:gas?3:wet?2:tube?1:solid?4:0},rear:{value:rear?1:0}},
    vertexShader:`
      varying vec3 vN, vEye; varying float edge;
      void main(){
        vec4 point=vec4(position,1.);edge=uv.y;
        #ifdef USE_INSTANCING
          point=instanceMatrix*point;
        #endif
        vec4 p=modelViewMatrix*point;
        vN=normalize(normalMatrix*normal);
        vEye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 vN,vEye; varying float edge;
      uniform int mode, rear;uniform float visibility;
      float band(float t,float w){return exp(-t*t/(w*w));}
      void main(){
        vec3 N=normalize(vN),V=normalize(vEye);
        if(rear==1)N=-N;
        float incidence=clamp(abs(dot(N,V)),.0,1.);
        float f=pow(1.-incidence,2.4);
        vec3 R=reflect(-V,N);
        float x=R.x,z=R.z,y=R.y;
        float r=rear==1 ? 0.4:1.;
        float glow=band(x+.835,.12)*smoothstep(-.1,.55,z)+band(x-.86,.085)*smoothstep(-.1,.45,z);
        float stripe=band(x+.91,.022)*smoothstep(-.2,.3,z)+band(x-.97,.014)*smoothstep(-.1,.3,z);
        float large=band(x-.60,.30)*smoothstep(.1,.52,z);
        float side=band(x-.66,.028)*smoothstep(.3,.5,-z);
        float high=clamp(stripe*.83+glow*.33+large*.094+side*.89+band(y-.85,.12)*.8,0.,1.);
        vec3 color=mix(vec3(.29,.18,.61),vec3(.63,.51,1.),.5+.5*x);
        float alpha=.036+f*.77+high*.55;
        if(mode==1){alpha+=.064;color+=vec3(.043,.033,.104);}
        if(mode==2){color=mix(vec3(.085,.041,.574),vec3(.288,.196,.933),.5+.5*x);
          alpha=.354+.38*f+high*.24; high*=.5; if(N.y>.6) {color=vec3(.336,.25,1.);alpha=.458;}}
        if(mode==4){color=mix(vec3(.23,.17,.5),vec3(.87,.77,1.),.45+.48*y);
          alpha=.56+f*.38;high+=.65*band(y+.26,.25);}
        color=mix(color,vec3(.94,.9,1.),clamp(.92*high+.71*f,0.,1.));
        if(mode==5){
          // A cooler edge at the heel and a tighter studio highlight along the fire-polished rim.
          float line=band(x+.786,.014)*smoothstep(-.1,.32,z)+band(x-.91,.019)*smoothstep(.19,.37,z);
          float fres=pow(1.-incidence,2.1);
          float contour=smoothstep(.025,.74,edge);
          float sheen=clamp(high+line*.28+contour*(.65*band(y+.18,.21)+.81*band(y-.66,.19)),0.,1.);
          vec3 tint=mix(vec3(.14,.09,.34),vec3(.68,.73,.985),.45+.42*y);
          color=mix(tint,vec3(.96,.945,1.),clamp(sheen+.59*fres+.09*contour,.0,1.));
          alpha=.03+.368*sheen+.79*fres+.25*contour+.18*edge;
          if(rear==1)alpha*=.66;
        }
        if(mode==6){
          float line=band(x+.50,.18)+band(x-.85,.084);
          color=mix(vec3(.086,.202,.63),vec3(.86,.95,1.),clamp(high*.76+.79*line+f*.7,.0,1.));
          alpha=.47+high*.41+.39*line+.39*f;
        }
        if(mode==3){
          float g=band(incidence-.34,.14);
          float dotLight=smoothstep(.938,.997,dot(N,normalize(vec3(-.49,.61,.67))));
          float lower=band(N.x-.32,.44)*band(N.y+.77,.17);
          alpha=.09+.88*g+.55*f+dotLight+lower*.81;
          color=mix(vec3(.23,.13,.56),vec3(.55,.77,1.),g*.83+f+lower);
          color=mix(color,vec3(1.),clamp(.95*dotLight+g*.38+.66*lower,0.,1.));
        }
        gl_FragColor=vec4(color,min(1.,alpha*r)*visibility);
        #include <colorspace_fragment>
      }`
  })
  mat.name='Optical '+kind+(rear?' inside':'')
  mat.userData={kind,rear}
  return mat
}

export function graduation(type){
  const tube=type==='tube'||type==='tube50',measure=type==='reserve'
  const count=tube?(type==='tube50'?50:30):measure?10:20
  return ink(512,1536,(c,w,h)=>{
    c.fillStyle='#f9f6ff';c.strokeStyle='#fbfaff'
    c.textAlign='left';c.textBaseline='middle'
    c.font='bold '+(tube?53:57)+'px Arial, sans-serif'
    for(let i=0;i<=count;i++){
      const y=100+(h-204)*(tube?i/count:1-i/count)
      const big=i%(tube?(type==='tube50'?10:5):measure?2:4)===0
      if(i===0&&!tube)continue
      const l=big?128:i%2?56:85
      c.fillRect(24,y-(big?4:3),l,big?8:6)
      if(big)c.fillText(String(tube?i:measure?i*20:i*50),176,y+3)
    }
    if(!tube){
      c.font='bold 42px Arial, sans-serif';c.fillText('mL',measure?307:324,101)
      c.fillRect(25,30,116,8)
    }
  })
}
export function pouchArt(){
 return ink(768,1024,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,750,900)
  g.addColorStop(0,'#e5dbff');g.addColorStop(.5,'#fffaff');g.addColorStop(1,'#ecddff')
  c.fillStyle=g;c.fillRect(0,0,w,h)
  c.fillStyle='#a693ff';c.beginPath();c.moveTo(0,681);c.bezierCurveTo(300,878,445,488,768,658);c.lineTo(768,h);c.lineTo(0,h);c.fill()
  c.fillStyle='#6042ce';c.beginPath();c.moveTo(0,765);c.bezierCurveTo(300,555,502,885,768,705);c.lineTo(768,h);c.lineTo(0,h);c.fill()
  c.textAlign='center';c.fillStyle='#332166'
  c.font='bold 104px Arial, sans-serif';c.fillText('BAKING',399,382,487);c.fillText('SODA',399,489,410)
  c.font='500 50px Arial, sans-serif';c.fillText('NaHCO',390,575);c.font='500 34px Arial, sans-serif';c.fillText('3',487,584)
  c.fillStyle='#7456d9';for(const [x,y,r] of [[365,212,30],[413,168,17],[422,224,11]]){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  }
  c.fillStyle='#ede4ff';c.font='bold 28px Arial, sans-serif';c.fillText('SODIUM BICARBONATE',384,854)
  c.font='26px Arial, sans-serif';c.fillText('454 g',384,902)
  c.fillStyle='#c4b0f0';c.fillRect(0,0,w,69);c.fillRect(0,h-46,w,46)
  for(let i=0;i<w;i+=9){c.fillStyle='#a58cd571';c.fillRect(i,0,3,69);c.fillRect(i,h-46,3,46)}
  c.fillStyle='#7d64c0';c.fillRect(0,90,w,6)
 })
}
const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
export function drawMeter(map,v,amps,watts,on,cc=false){
 const c=map.image.getContext('2d')
 c.clearRect(0,0,768,512);c.fillStyle='#0d0915';c.fillRect(0,0,768,512)
 const panel=c.createLinearGradient(0,0,768,512);panel.addColorStop(0,'#251b32');panel.addColorStop(.52,'#100c19');panel.addColorStop(1,'#090912')
 c.fillStyle=panel;c.fillRect(0,0,768,512)
 const segment=[[9,0,52,0],[59,7,59,52],[59,66,59,111],[52,118,9,118],[2,111,2,66],[2,52,2,7],[9,59,52,59]]
 const rows=[v.toFixed(2).padStart(5,'0'),amps.toFixed(3),watts.toFixed(amps*v<10?3:2)]
 for(let j=0;j<3;j++){
  const y=46+155*j
  c.save();c.translate(38,y);c.transform(1,0,-.07,1,10,0)
  let x=0;c.lineWidth=11;c.lineCap='round';c.shadowColor='#ff2514'
  for(const d of rows[j]){
    if(d==='.'){c.fillStyle=on?'#ff7054':'#361421';c.fillRect(x-14,107,12,12);x+=18;continue}
    segment.forEach(([a,b,e,f],i)=>{
     const lit=on&&digits[+d]?.includes('abcdefg'[i]);c.strokeStyle=lit?'#ff6247':'#361421'
     c.shadowBlur=lit?16:0;c.beginPath();c.moveTo(x+a,b);c.lineTo(x+e,f);c.stroke()
    });x+=91
  }
  c.restore();c.font='bold 54px Arial, sans-serif';c.fillStyle=on?'#ff896f':'#593134';c.fillText('VAW'[j],473,y+82)
 }
 c.font='bold 32px Arial, sans-serif'
 for(let i=0;i<2;i++){
  const active=on&&(i?cc:!cc)
  c.fillStyle=active?(i?'#ffb650':'#62ffb6'):'#363341'
  c.beginPath();c.arc(590,101+68*i,12,0,Math.PI*2);c.fill()
  c.fillStyle=active?'#f2efff':'#81798c';c.fillText(i?'C.C':'C.V',625,112+68*i)
 }
 c.font='bold 23px Arial, sans-serif';c.fillStyle='#887998';c.fillText('OUTPUT',574,450)
 map.needsUpdate=true
}
