import {shot,beginSwim,diveSeconds,swimEnd} from './dive.mjs'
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
const pi=Math.PI,tau=2*pi
let seed=404
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
let canvas=$('animals'), renderer, W,H,ratio,elapsed=0,advance=0,mode='reef',paused=mobileMotion.matches
let last=performance.now(),pointer={x:0,y:0,intensity:0},mx=0,my=0,biasX=0,biasY=0
let sound=false, context, volume, playId=0, visualDirty=true, departed=false
let fly=null,originX=0,originY=0,reduced=false,waiting=false,visible=true,slowFrames=0,framesSeen=0,adaptive=false
const quality=new URLSearchParams(location.search).get('mode')
const ocean=makeOcean()
const creatures=ocean.all
// Also support upgrading the historical embed.html without changing its event bridge.
const shade=root.querySelector('.depth'),cinema=$('cinema')
cinema.after(shade,canvas,$('rings'))
canvas.setAttribute('aria-hidden','true')
if(typeof config.onExperiment==='function')root.dataset.embedded='true'
// Extend the edge colors beyond the widescreen picture without another player.
// A tiny, softly filtered surface keeps the entire diagram visible in portrait.
const spill=document.createElement('canvas')
spill.id='spill';spill.width=24;spill.height=24
spill.setAttribute('aria-hidden','true')
cinema.prepend(spill)
const ambient=spill.getContext('2d',{alpha:false})
let prevSpill=-1
function extendColors(force=false){
 if(!ambient||movie.readyState<2||Math.abs(W/H-16/9)<.04||movie.currentTime<4.5)return
 if(!force&&Math.abs(movie.currentTime-prevSpill)<.085)return
 prevSpill=movie.currentTime
 ambient.drawImage(movie,0,0,spill.width,spill.height)
}
const fadeAnimals=a=>{canvas.style.opacity=String(a);water.style.opacity=String(a)}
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
   if(ocean.shark.loop%6>1.6)preload((current+1)%6)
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
// Ambient light in the interactive opening. The offline camera then takes over.
const motes=Array.from({length:1090},(_,i)=>({
 x:(rand()-.5)*2.6,y:(rand()-.5)*2.6,d:rand(),r:.27+rand()**4*1.65,s:rand()*tau,
 bubble:i%8===0
}))
function volumeAt(t){
 ctx.clearRect(0,0,W,H)
 const cx=W*.5,cy=H*.5
 for(let i=0;i<390;i++){
  const b=motes[i],z=b.d+.014
  const x=cx+(b.x+.012*Math.cos(t*.43+b.s))*W/z-biasX*.26/z
  const y=cy+(((b.y+1.5-t*(.004+.003*b.r))%2.6+2.6)%2.6-1.3)*H/z-biasY*.27/z
  if(x<-60||x>W+60||y<-60||y>H+60)continue
  const radius=Math.min(12,b.r/(z+.15))
  ctx.globalAlpha=(.39+.2*Math.sin(b.s+1.4*t))*smooth(1.04,.77,z)
  if(b.bubble && radius>2){
   const r=radius*1.25
   ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.strokeStyle='rgba(173,233,255,.68)';ctx.lineWidth=.7;ctx.stroke()
   ctx.beginPath();ctx.arc(x,y,.83*r,3.71,4.86);ctx.strokeStyle='rgba(236,251,255,.84)';ctx.lineWidth=.5+r*.094;ctx.stroke()
  }else{
   ctx.beginPath();ctx.arc(x,y,radius*.61,0,tau);ctx.fillStyle='#adf1ff';ctx.fill()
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
 if(volume)volume.gain.setTargetAtTime(sound&&visible&&!paused&&(mode==='reef'||(mode==='zoom'&&!fly))?.29:0,context.currentTime,.32)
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
  movie.src=assets+'dive.mp4'
  movie.load()
 }
 // This seek also resets a replay, including on Safari. The element stays
 // inline and is started inside the button gesture even with sound enabled.
 movie.currentTime=reduced?diveSeconds:0
}
function dive(){
 if(mode!=='reef')return
 config.onDive?.()
 playId++;advance=0;last=performance.now()
 paused=false;reduced=mobileMotion.matches;waiting=true;fly=null
 pointer.intensity=0
 setMode('zoom');$('motion').focus({preventScroll:true})
 mx=my=0
 seekIntro()
 const id=playId
 setTimeout(()=>{
  if(id===playId&&mode==='zoom'&&waiting&&!paused&&!movie.error)message('Loading the dive…')
 },950)
 play()
}
function goBack(){
 if(departed)return
 config.onReef?.()
 playId++;movie.pause();paused=mobileMotion.matches
 advance=0;pointer.intensity=0;fly=null;waiting=false;prevSpill=-1
 for(const c of creatures)c.visibility=1
 $('habitat').style.opacity='1';cinema.style.opacity='0'
 shade.style.opacity='1';canvas.style.opacity='1';water.style.opacity='1'
 progress.style.transform='scaleX(0)'
 movie.style.transform='none';movie.style.maskImage='none'
 if(ambient)ambient.clearRect(0,0,spill.width,spill.height)
 setMode('reef');$('dive').focus({preventScroll:true})
}
function blocked(){
 if(mode!=='film'&&mode!=='zoom')return
 paused=true;motionLabel();setVolume()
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
 visualDirty=true
 if(mode==='film'||mode==='zoom'){
  if(paused)movie.pause()
  else play()
 }
 setVolume();motionLabel()
}
function fail(){
 if(mode==='reef'||mode==='done')return
 paused=true;motionLabel();setVolume()
 message('The film could not load.','Retry',()=>{goBack();dive()})
}
function openLab(reason="skip"){
 if(departed||typeof config.onExperiment!=='function')return
 if(mode!=='done')setMode('done')
 movie.pause()
 departed=true
 root.inert=true
 setVolume()
 config.onExperiment({sound,reason})
}
function finish(){
 if(departed||mode==='reef')return
 setMode('done')
 if(typeof config.onExperiment==='function'){openLab('complete');return}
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
movie.addEventListener('playing',()=>{
 if(mode!=='film'&&mode!=='zoom')return
 waiting=false
 $('status').hidden=true
 visualDirty=true
})
movie.addEventListener('loadedmetadata',()=>{
 if(mode==='zoom'&&reduced&&movie.currentTime<diveSeconds-.02)movie.currentTime=diveSeconds
})
window.addEventListener('resize',resize)
document.addEventListener('visibilitychange',()=>{
 visible=!document.hidden;last=performance.now()
 if(!visible&&(mode==='film'||mode==='zoom')&&!paused)freeze()
 setVolume()
})
window.addEventListener('keydown',e=>{
 if(departed)return
 if(e.key==='Escape'&&mode!=='reef')goBack()
 if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();freeze()}
})
function positionFilm(t){
 const area=shot(W,H,t,originX,originY)
 movie.style.transform='translate3d('+area.left+'px,'+area.top+'px,0) scale('+(area.width/1600)+')'
 const soft=Math.abs(W/H-16/9)>.04
 if(soft&&area.iris>.01){
  const feather=(W/H<1.1?11:W/H<16/9?5:2.6)*area.iris
  movie.style.maskImage='linear-gradient('+(W/H<16/9?'180':'90')+'deg,transparent,#000 '+feather+'%,#000 '+(100-feather)+'%,transparent)'
 }else movie.style.maskImage='none'
 return area
}
function swim(t,dt){
 // Keep the behind-the-scenes autonomous clock running for a natural Back to reef.
 if(!fly){
  ocean.tick(0,W,H,pointer,1)
  fly=beginSwim(ocean)
  originX=biasX;originY=biasY;setVolume()
 }
 const area=positionFilm(t)
 const opening=smooth(0,.32,t)
 cinema.style.opacity=String(opening)
 $('habitat').style.opacity=String(1-smooth(.33,.41,t))
 shade.style.opacity=String(1-smooth(0,.85,t))
 water.style.opacity=String(1-smooth(.08,1.35,t))
 canvas.style.opacity=String(1-smooth(2.81,swimEnd,t))
 if(t<swimEnd){
  ocean.tick(dt,W,H,pointer,1)
  fly(t,W,H,area)
  renderer?.draw(elapsed,area)
  if(t<1.35)volumeAt(elapsed)
 }
}
function frame(now){
 if(departed)return
 requestAnimationFrame(frame)
 if(!visible)return
 const delta=Math.max(0,(now-last)*.001)
 let dt=Math.min(.076,delta)
 if(now-last<(mode==='zoom'||mode==='film'?10:14)&&!visualDirty)return
 last=now
 if(paused&&!visualDirty)return
 if(paused)dt=0
 if(mode==='reef'&&!paused&&renderer&&root.dataset.graphics==='live'&&quality!=='live'&&!adaptive){
  if(framesSeen++>4){
    slowFrames=clamp(slowFrames+(delta>.053?1:-.6),0,15)
    if(slowFrames>8){adaptive=true;fallback().catch(()=>{})}
  }
 }
 const redraw=visualDirty
 visualDirty=false
 if(mode==='done'){if(redraw){positionFilm(diveSeconds);extendColors(true)}return}
 if(mode==='film'||(mode==='zoom'&&!waiting)){
  const t=movie.currentTime
  const duration=movie.duration||23
  const offset=reduced?diveSeconds:0
  progress.style.transform='scaleX('+clamp((t-offset)/(duration-offset))+')'
  extendColors(redraw)
  if(mode==='film'){if(redraw)positionFilm(diveSeconds);return}
  if(t>=diveSeconds||reduced){
   setMode('film')
   cinema.style.opacity='1';$('habitat').style.opacity='0';shade.style.opacity='0';fadeAnimals(0)
   positionFilm(diveSeconds)
   ctx.clearRect(0,0,W,H)
   return
  }
  const travel=clamp(t-advance,0,.24)
  if(!travel&&!redraw&&fly)return
  elapsed+=travel
  advance=t
  swim(t,travel)
  return
 }
 elapsed+=dt
 pointer.intensity*=Math.exp(-dt*2.9)
 const damp=1-Math.exp(-dt*2.2)
 biasX+=(-mx*.010-biasX)*damp
 biasY+=(-my*.010-biasY)*damp
 creaturesAt(elapsed,dt,1)
 volumeAt(elapsed)
}
resize();motionLabel()
init().catch(()=>{root.dataset.graphics='still';$('habitat').style.background='url('+assets+'canyon.webp) center/cover'})
requestAnimationFrame(frame)
