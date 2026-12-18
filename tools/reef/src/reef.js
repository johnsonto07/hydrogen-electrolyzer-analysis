import {makeOcean} from './ocean.mjs'
import {species,reefRect,paintSchool} from './layers.mjs'
// Full-screen intro controller. The hosted demo links out. In the project, set
// window.hydrogenIntro.onExperiment to reveal the existing lab in place.
const $=id=>document.getElementById(id)
const config=window.hydrogenIntro||{}
const assets=config.assets||'./assets/'
const root=$('experience'), backdrop=$('backdrop'), water=$('water'), movie=$('film')
const ctx=water.getContext('2d')
const mobileMotion=matchMedia('(prefers-reduced-motion: reduce)')
const progress=$('progress').firstElementChild
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b))
function smooth(a,b,x){const v=clamp((x-a)/(b-a));return v*v*(3-2*v)}
const mix=(a,b,t)=>a+(b-a)*t,pi=Math.PI,tau=2*pi
let seed=404
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
let canvas=$('animals'), renderer, W,H,ratio,elapsed=0,advance=0,mode='reef',paused=mobileMotion.matches
let last=performance.now(),pointer={x:0,y:0,intensity:0},mx=0,my=0,biasX=0,biasY=0
let sound=false, context, volume, playId=0, visualDirty=true, departed=false
let diveLength=4,visible=true,slowFrames=0,framesSeen=0,adaptive=false
const quality=new URLSearchParams(location.search).get('mode')
const ocean=makeOcean()
const creatures=ocean.all
const image=async file=>{
 const img=new Image()
 img.src=assets+file
 await img.decode()
 return img
}
const layers=Promise.all(['middle','near'].map(name=>image('occlusion-'+name+'.png')))
async function baked(){
 const atlases=await Promise.all(species.map(k=>image(k+'.webp')))
 const reefs=await layers
 const turns=[],passages=[],loading=new Set()
 species.forEach((k,i)=>image(k+(i?'-stroke.webp':'-turn.webp')).then(img=>{turns[i]=img}).catch(()=>{}))
 // Stream the six segments only on devices using the pre-rendered fallback.
 // The ordinary swim atlas stays available on a constrained connection.
 function preload(n){
  if(passages[n]||loading.has(n)||navigator.connection?.saveData)return
  loading.add(n)
  image('passage-'+n+'.webp').then(img=>{passages[n]=img;visualDirty=true}).catch(()=>{})
 }
 preload(0)
 const stage=canvas.getContext('2d')
 return {
  resize(w,h,dpr){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);stage.setTransform(dpr,0,0,dpr,0,0)},
  draw(t,rect){
   const current=Math.floor((ocean.shark.loop||0)/6)
   preload(current)
   if(ocean.shark.loop%6>2.7)preload((current+1)%6)
   paintSchool(stage,creatures,W,H,rect,atlases,turns,passages,reefs)
  },dispose(){}
 }
}
async function init(){
 const light=quality==='light'||navigator.connection?.saveData
 const gl=!light && canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:true})
 try{
   if(!gl)throw new Error('Using rendered frame sets')
   const info=gl.getExtension('WEBGL_debug_renderer_info')
   if(quality!=='live'&&info&&/SwiftShader|llvmpipe|software rasterizer|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))){
     await fallback()
     return
   }
   renderer=await (await import('./live.js')).setup(canvas,creatures,assets,gl,await layers)
   canvas.addEventListener('webglcontextlost',()=>{fallback().catch(()=>{})},{once:true})
   root.dataset.graphics='live'
 }catch(error){
   if(gl)console.warn('Using the low-power reef.',error)
   await fallback()
 }
 resize()
}
async function fallback(){
 if(root.dataset.graphics==='light')return
 root.dataset.graphics='light'
 const old=canvas,prior=renderer
 const replacement=canvas.cloneNode(false)
 canvas=replacement
 try{
   const stage=await baked()
   old.replaceWith(replacement)
   renderer=stage
   prior?.dispose()
   resize()
 }catch(e){
   canvas=old
   if(!prior)throw e
   root.dataset.graphics='live'
 }
}
function resize(){
 W=root.clientWidth;H=root.clientHeight
 ratio=Math.min(1.75,window.devicePixelRatio||1,Math.sqrt(3500000/(W*H)))
 renderer?.resize(W,H,ratio)
 const dpr=Math.min(1.4,ratio)
 water.width=Math.round(W*dpr);water.height=Math.round(H*dpr)
 ctx.setTransform(dpr,0,0,dpr,0,0)
 visualDirty=true
}
function creaturesAt(t,dt,zoom){
 const area=reefRect(W,H,zoom,biasX,biasY)
 backdrop.style.transform='translate('+area.left+'px,'+area.top+'px) scale('+(area.width/1280)+')'
 ocean.tick(dt,W,H,pointer,zoom)
 renderer?.draw(t,area)
}
// Every mote has its own distance to the camera. Fly through successive
// volumes, first passing the shoal and suspended bubbles, then the molecule.
// Pass through a field of rotating H2O units at different depths. Their
// positions project outward as the camera advances, leaving the target clear.
const clusters=Array.from({length:76},(_,i)=>({
 angle:i*2.39996,rad:.074+rand()*.38,dist:.6+1.1*rand(),seed:rand()*tau,spin:(rand()-.5)*1.8
}))
function molecularCloud(p){
 if(p<.392||p>.917)return
 const a=smooth(.392,.585,p)*(1-smooth(.69,.917,p))
 const d=(p-.41)*3.23
 for(const c of clusters){
  const z=c.dist-d
  if(z<.052)continue
  const x=W*(.5+Math.cos(c.angle)*c.rad/z)
  const y=H*(.5+Math.sin(c.angle)*c.rad/z)
  const R=Math.min(W,H)*.012/z
  if(x<-R*2||x>W+R*2||y<-R*2||y>H+R*2)continue
  const op=a*clamp(1.04-z*.57)*.85
  const theta=c.seed+c.spin*d
  const yaw=c.seed*3+1.2*d
  const atoms=[{x,y,r:R,z:0,oxygen:true}]
  for(const side of [-1,1]){
   const f=theta+side*.912
   const tx=Math.sin(f)*1.26*R
   atoms.push({x:x+tx*Math.cos(yaw),y:y+Math.cos(f)*1.26*R,r:.588*R,z:tx*Math.sin(yaw)})
  }
  atoms.sort((a,b)=>a.z-b.z)
  for(const atom of atoms){
   const {x,y,r,oxygen}=atom
   const g=ctx.createRadialGradient(x-.3*r,y-.46*r,.04*r,x,y,r)
   g.addColorStop(0,'#ecfbff')
   g.addColorStop(.19,oxygen?'#8aaffb':'#9acfef')
   g.addColorStop(.72,oxygen?'#4719a2':'#5062ac')
   g.addColorStop(.9,oxygen?'#7946d2':'#8f98ef')
   g.addColorStop(1,'#c7f9ff')
   ctx.globalAlpha=op
   ctx.fillStyle=g
   ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()
   ctx.lineWidth=Math.max(.6,r*.064);ctx.strokeStyle='#a2ecff';ctx.stroke()
  }
 }
 ctx.globalAlpha=1
}

const motes=Array.from({length:1090},(_,i)=>({
 x:(rand()-.5)*2.6,y:(rand()-.5)*2.6,d:rand(),r:.27+rand()**4*1.65,s:rand()*tau,
 bubble:i%8===0
}))
function volumeAt(t,p){
 ctx.clearRect(0,0,W,H)
 const dive=smooth(.04,.53,p),blend=1-smooth(.69,.971,p),travel=p**2.2*3.8
 if(blend<=0)return
 const cx=W*.5,cy=H*.5
 const count=380+Math.floor(710*dive)
 for(let i=0;i<count;i++){
  const b=motes[i],z=(b.d-travel%1+1)%1+.014
  const x=cx+(b.x+.012*Math.cos(t*.43+b.s))*W/z-biasX*.26/z
  const y=cy+(((b.y+1.5-t*(.004+.003*b.r))%2.6+2.6)%2.6-1.3)*H/z-biasY*.27/z
  if(x<-60||x>W+60||y<-60||y>H+60)continue
  const radius=Math.min(12,b.r/(z+.15))*(1+.54*dive)
  const opacity=smooth(1.04,.77,z)*blend
  ctx.globalAlpha=(.39+.2*Math.sin(b.s+1.4*t))*opacity
  if(b.bubble && (dive>.08||radius>2)){
    const r=radius*(1.25+3.22*dive)
    ctx.beginPath();ctx.arc(x,y,r,0,tau)
    ctx.strokeStyle='rgba(173,233,255,.68)';ctx.lineWidth=.7;ctx.stroke()
    ctx.beginPath();ctx.arc(x,y,.83*r,3.71,4.86)
    ctx.strokeStyle='rgba(236,251,255,.84)';ctx.lineWidth=.5+r*.094;ctx.stroke()
    ctx.beginPath();ctx.arc(x,y,.91*r,.15,1.69)
    ctx.strokeStyle='rgba(129,227,255,.49)';ctx.stroke()
  }else{
    ctx.beginPath();ctx.arc(x,y,radius*.61,0,tau);ctx.fillStyle='#adf1ff';ctx.fill()
    if(dive>.06){
     ctx.beginPath();ctx.moveTo(x,y)
     const k=dive*.067/(z+.35);ctx.lineTo(x+(x-cx)*k,y+(y-cy)*k)
     ctx.lineWidth=radius*.64;ctx.strokeStyle='rgba(142,222,255,.44)';ctx.stroke()
    }
  }
 }
 ctx.globalAlpha=1
}
function move(e,click){
 if(mode!=='reef'||paused||e.target.closest('button,a'))return
 pointer.x=e.clientX;pointer.y=e.clientY
 mx=W/2-pointer.x;my=H/2-pointer.y
 pointer.intensity=click?3:Math.max(1.12,pointer.intensity)
 if(click){
  const ring=document.createElement('div')
  ring.className='ring';ring.style.left=e.clientX+'px';ring.style.top=e.clientY+'px'
  $('rings').appendChild(ring)
  setTimeout(()=>ring.remove(),1550)
 }
}
root.addEventListener('pointermove',e=>move(e,false),{passive:true})
root.addEventListener('pointerdown',e=>{if(!e.target.closest('button,a'))move(e,true)})
root.addEventListener('pointerleave',()=>{mx=my=0})
function setVolume(){
 if(volume)volume.gain.setTargetAtTime(sound&&visible&&!paused&&(mode==='reef'||mode==='zoom')?.29:0,context.currentTime,.32)
 movie.muted=!sound
 $('sound').setAttribute('aria-pressed',String(sound))
 $('sound').querySelector('span').textContent=sound?'Sound on':'Sound off'
}
function toggleSound(){
 sound=!sound
 if(sound&&!context && window.AudioContext){
  context=new AudioContext()
  const noise=context.createBuffer(1,context.sampleRate*4,context.sampleRate)
  const samples=noise.getChannelData(0)
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
  const src=context.createBufferSource(),filter=context.createBiquadFilter()
  src.buffer=noise;src.loop=true;filter.type='lowpass';filter.frequency.value=244;filter.Q.value=.35
  const current=context.createOscillator(),amount=context.createGain()
  current.frequency.value=.14;amount.gain.value=75;current.connect(amount).connect(filter.frequency)
  volume=context.createGain();volume.gain.value=0
  src.connect(filter).connect(volume).connect(context.destination)
  current.start();src.start()
 }
 if(sound)context?.resume()
 setVolume()
}
function motionLabel(){
 const label=(paused?'Play ':'Pause ')+(mode==='reef'?'reef':'intro')
 $('motion').setAttribute('aria-label',label);$('motion').title=label
 $('motion').classList.toggle('interrupted',paused)
}
function setMode(next){
 mode=next;root.dataset.state=mode
 $('front').inert=mode!=='reef'
 $('cinema').setAttribute('aria-hidden',String(mode==='reef'))
 $('back').hidden=mode==='reef'
 $('finish').hidden=mode!=='done'
 $('status').hidden=true
 $('progress').hidden=mode==='reef'||mode==='done'
 visualDirty=true
 motionLabel();setVolume()
}
function message(text,label,callback){
 $('statusText').textContent=text
 $('status').hidden=false;$('resume').hidden=!label
 $('resume').textContent=label||'';$('resume').onclick=callback||null
}
function seekIntro(){
 movie.preload='auto'
 if(!movie.getAttribute('src')||movie.error){
  movie.src=assets+'electrolysis.mp4'
  movie.load()
 }else movie.currentTime=0
}
function dive(){
 if(mode!=='reef')return
 config.onDive?.()
 playId++;advance=0;last=performance.now()
 paused=false;diveLength=mobileMotion.matches?0:4
 pointer.intensity=0
 setMode('zoom');$('motion').focus({preventScroll:true})
 mx=my=0
 seekIntro()
 // Unlock media on the same gesture, then hold the opening frame for the approach.
 const id=playId
 movie.play().then(()=>{
   if(mode==='zoom'&&id===playId){movie.pause();movie.currentTime=0}
 }).catch(()=>{})
}
function goBack(){
 config.onReef?.()
 playId++;movie.pause();paused=mobileMotion.matches
 advance=0;elapsed=0;pointer.intensity=0
 $('habitat').style.opacity='1';$('cinema').style.opacity='0'
 $('flare').style.opacity='0';progress.style.transform='scaleX(0)'
 movie.style.transform='none';movie.style.maskImage='none'
 setMode('reef');$('dive').focus({preventScroll:true})
}
function blocked(){
 if(mode!=='film')return
 paused=true;motionLabel()
 message('','Play film',play)
}
function play(){
 const id=playId
 paused=false;motionLabel();setVolume()
 $('status').hidden=true
 movie.play().catch(()=>{
   if(id===playId&&!paused&&!movie.error)blocked()
 })
}
function freeze(){
 if(mode==='done')return
 paused=!paused
 if(mode==='film'){
  if(paused)movie.pause()
  else play()
 }
 setVolume();motionLabel()
}
function fail(){
 if(mode==='reef'||mode==='done')return
 paused=true;motionLabel()
 message('The film could not load.','Retry',()=>{goBack();dive()})
}
function openLab(){
 if(typeof config.onExperiment!=='function')return
 if(mode!=='done')setMode('done')
 movie.pause()
 departed=true
 root.inert=true
 setVolume()
 config.onExperiment({sound})
}
function finish(){
 setMode('done')
 if(typeof config.onExperiment==='function'){openLab();return}
 $('finish').firstElementChild.focus({preventScroll:true})
}
for(const a of root.querySelectorAll('.lab')){
 if(config.labUrl)a.href=config.labUrl
 if(typeof config.onExperiment==='function')a.addEventListener('click',e=>{e.preventDefault();openLab()})
}
$('motion').onclick=freeze
$('sound').onclick=toggleSound
$('dive').onclick=dive
$('back').onclick=goBack;$('again').onclick=goBack
movie.addEventListener('ended',finish)
movie.addEventListener('error',fail)
movie.addEventListener('waiting',()=>{if(mode==='film'&&!paused)message('Loading the dive…')})
movie.addEventListener('playing',()=>{if(mode==='film')$('status').hidden=true})
window.addEventListener('resize',resize)
document.addEventListener('visibilitychange',()=>{
 visible=!document.hidden;last=performance.now()
 if(!visible&&mode==='film'&&!paused)freeze()
 setVolume()
})
window.addEventListener('keydown',e=>{
 if(departed)return
 if(e.key==='Escape'&&mode!=='reef')goBack()
 if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();freeze()}
})
function frame(now){
 if(departed)return
 requestAnimationFrame(frame)
 if(!visible)return
 let delta=Math.max(0,(now-last)*.001)
 let dt=Math.min(.076,delta)
 if(now-last<(mode==='zoom'||mode==='film'?11:15)&&!visualDirty)return
 last=now
 if(paused&&!visualDirty)return
 if(paused)dt=0
 if(mode==='reef'&&!paused&&renderer&&root.dataset.graphics==='live'&&quality!=='live'&&!adaptive){
  // Calibrate with actual animation frame times after model and shader startup.
  if(framesSeen++>4){
    slowFrames=clamp(slowFrames+(delta>.053?1:-.6),0,15)
    if(slowFrames>8){adaptive=true;fallback().catch(()=>{})}
  }
 }
 visualDirty=false
 if(mode==='done')return
 if(mode==='film'){
   progress.style.transform='scaleX('+clamp((diveLength+movie.currentTime)/(diveLength+(movie.duration||16)))+')'
   return
 }
 elapsed+=dt
 pointer.intensity*=Math.exp(-dt*2.9)
 const damp=1-Math.exp(-dt*2.2)
 biasX+=(-mx*.010-biasX)*damp
 biasY+=(-my*.010-biasY)*damp
 let p=0
 if(mode==='zoom'){
  if(!paused)advance=Math.min(diveLength,advance+delta)
  const ready=movie.readyState>=2
  if(!ready&&advance>diveLength*.72){
    advance=diveLength*.72
    if(!movie.error)message('Loading the dive…')
  }else if(!movie.error)$('status').hidden=true
  p=diveLength?clamp(advance/diveLength):ready?1:0
  $('habitat').style.opacity=1-smooth(.3,.73,p)
  const emergence=smooth(.54,1,p)
  $('cinema').style.opacity=smooth(.53,.862,p)
  movie.style.transform='scale('+mix(.08,1,emergence)+')'
  const core=29+60*emergence**4
  movie.style.maskImage=p>=.992?'none':'radial-gradient(ellipse at center, black '+core+'%, transparent '+(core+28)+'%)'
  $('flare').style.opacity=.19*smooth(.43,.6,p)*(1-smooth(.61,.82,p))
  progress.style.transform='scaleX('+(advance/(diveLength+16))+')'
  if(p===1&&ready&&!paused){
   setMode('film')
   ctx.clearRect(0,0,W,H);movie.style.transform='none';movie.style.maskImage='none'
   play();return
  }
 }
 if(p<.74){
  const zoom=1+10*p**2.55
  creaturesAt(elapsed,dt,zoom)
 }
 volumeAt(elapsed,p)
 molecularCloud(p)
}
resize();motionLabel()
init().catch(()=>{root.dataset.graphics='still';$('habitat').style.background='url('+assets+'canyon.webp) center/cover'})
requestAnimationFrame(frame)
