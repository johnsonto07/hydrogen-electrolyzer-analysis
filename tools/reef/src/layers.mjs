// The compositing math is shared by the lightweight Canvas renderer and the
// review render. The GPU samples the same two masks in screen coordinates.
export const species=['blacktip','blue-tang','butterfly','anthias']
const lengths=[2.32,1.04,1.28,.7],frames=[24,12,12,8],sizes=[1.12,1.11,1.1,1.12]
export function reefRect(w,h,zoom,biasX,biasY){
 const s=1+(zoom-1)*.68
 const factor=Math.max(w/1280,h/720)*1.03
 const width=1280*factor*s,height=720*factor*s
 const shift=(w/h<=1.1?.03:0)*(1.03*w-1280*factor)*s
 return {left:(w-width)*.5-biasX+shift,top:(h-height)*.5-biasY,width,height}
}
function sprite(ctx,c,images,turns,passages){
 const k=c.kind
 let img,width,height,col,row,sw,sh
 const sheet=Math.floor((c.loop||0)/6)
 const cruise=!k&&passages[sheet]&&passages[sheet].width
 ctx.save()
 ctx.translate(c.x,c.y)
 if(cruise){
   img=passages[sheet]
   const i=Math.min(71,Math.floor((c.loop-6*sheet)*12))
   col=i%6;row=Math.floor(i/6);sw=img.width/6;sh=img.height/12
   width=c.length*1.16;height=width*sh/sw
 }else{
   const turn=Math.acos(Math.cos(c.yaw))
   const oblique=Math.min(turn,Math.PI-turn)
   const turning=!!turns[k]&&oblique>.36
   img=turning?turns[k]:images[k]
   const phase=Math.floor(c.swimTime/lengths[k]*frames[k])%frames[k]
   if(turning&&k!==0){
     // Each bearing has a complete, independent tail-beat cycle.
     col=Math.round((oblique-.30)*7/1.265)+(c.yaw>0?8:0)
     row=phase;sw=img.width/16;sh=img.height/frames[k]
   }else{
     const i=turning?Math.round((frames[k]-1)*(turn-.31)/(Math.PI-.62)):phase
     col=i%4;row=Math.floor(i/4);sw=img.width/4;sh=img.height*4/frames[k]
   }
   width=c.length*sizes[k];height=width*sh/sw
   ctx.rotate(-Math.atan2(Math.sin(c.pitch)*Math.cos(c.yaw),Math.cos(c.pitch))-.034*c.roll)
   if((k!==0||!turning)&&Math.cos(c.yaw)<0)ctx.scale(-1,1)
 }
 ctx.globalAlpha=(k?1-c.haze:1)*(c.visibility??1)
 ctx.drawImage(img,col*sw,row*sh,sw,sh,-width*.5,-height*.553,width,height)
 if(!k){
   // The shark is painted first. Attenuate its contrast with water color,
   // preserving opacity even when it swims across the shafts of sunlight.
   ctx.globalCompositeOperation='source-atop'
   ctx.fillStyle='#075ebf'
   ctx.globalAlpha=.045+c.haze
   ctx.fillRect(-width*.53,-height*.6,width*1.06,height*1.2)
 }
 ctx.restore()
}
export function paintSchool(ctx,creatures,W,H,rect,images,turns,passages,reefs){
 ctx.clearRect(0,0,W,H)
 const sorted=creatures.filter(c=>c.inView).sort((a,b)=>a.z-b.z)
 const mask=(img,area)=>{
   if(area.passed)return
   ctx.globalCompositeOperation='destination-out'
   ctx.drawImage(img,area.left,area.top,area.width,area.height)
   ctx.globalCompositeOperation='source-over'
 }
 for(const c of sorted)if(!c.front)sprite(ctx,c,images,turns,passages)
 mask(reefs[0],rect.middle||rect)
 for(const c of sorted)if(c.front)sprite(ctx,c,images,turns,passages)
 mask(reefs[1],rect.near||rect)
}
