// Coordinates use viewport fractions. Depth increases away from the lens.
// A closed spline through the canyon. Viewpoint-relative distance is projected
// as inverse size, with yaw and bank derived from the local course.
const TAU=Math.PI*2
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
const blend=(a,b,k)=>a+(b-a)*k
const ease=(a,b,x)=>{const k=clamp((x-a)/(b-a));return k*k*(3-2*k)}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const cycle=36
const track=[
 [0,   .706,.249,1.00],
 [2.6, .571,.199,1.028],
 [5,   .422,.173,1.197],
 [7.1, .337,.185,1.56],
 [9.6, .301,.208,2.15],
 [12,  .336,.228,2.75],
 [15,  .436,.233,3.29],
 [19,  .572,.303,3.67],
 [22,  .677,.315,3.47],
 [25,  .766,.247,2.95],
 [28,  .824,.199,2.31],
 [31,  .837,.225,1.68],
 [33,  .815,.252,1.282],
 [34.6,.772,.261,1.063]
]
function knot(i){
 const n=track.length
 const [time,x,y,d]=track[(i+n)%n]
 return [time+cycle*Math.floor(i/n),x,y,d]
}
function path(t){
 t=((t%cycle)+cycle)%cycle
 let i=0
 while(i+1<track.length&&track[i+1][0]<=t)++i
 const a=knot(i-1),b=knot(i),c=knot(i+1),d=knot(i+2)
 const len=c[0]-b[0],s=(t-b[0])/len,q=1-s
 return [1,2,3].map(k=>{
  const v=len*(c[k]-a[k])/(c[0]-a[0])
  const w=len*(d[k]-b[k])/(d[0]-b[0])
  return b[k]*(1+2*s)*q*q+c[k]*(1+2*q)*s*s+q*s*(v*q-w*s)
 })
}
function tangent(t){
 const [ax,ay,az]=path(t-.34),[bx,by,bz]=path(t+.34)
 const dx=(bx-ax)*(az+bz)*.5,dy=(by-ay)*(az+bz)*.155,dz=(bz-az)*.392
 return [Math.atan2(-dz,-dx),Math.atan2(dy,Math.hypot(dx,dz))]
}
export function passage(t){
 t=(t+cycle)%cycle
 const [x,y,d]=path(t)
 const [yaw,tilt]=tangent(t)
 const turn=wrap(tangent(t+.7)[0]-tangent(t-.7)[0])
 const phase=TAU*t/cycle
 const stroke=phase*15+.39*Math.sin(phase*3)
 return {x,y,d,t,yaw,pitch:tilt+.018*Math.sin(stroke*.6),roll:-.049+clamp(turn*.54,-.195,.195)+.048*Math.sin(stroke),
         swimTime:2.32*stroke/TAU,haze:.68*(1-Math.exp(-.55*(d-1)))}
}

// Autonomous fish swim by heading and tail beats. No stored starting positions
// or anchor points participate in the steering after the initial composition.
export function makeOcean(initialSeed=297){
 let seed=initialSeed
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const names=['blacktip','blue-tang','butterfly','anthias']
 const shark={name:names[0],kind:0}
 const fish=[]
 function put(kind,x,y,body,side,depth,front,pace,az=0){
  const phase=random()*TAU
  const yaw=(side>0?Math.PI:0)+az
  fish.push({name:names[kind],kind,u:x,v:y,body,phase,depth,front,pace,heading:yaw,tilt:(random()-.5)*.12,
    speed:pace,bank:0,swimTime:random()*1.65,turnRate:0,alarm:0,lockout:0,delay:0,escape:false,
    cruiseAngle:yaw,cruiseTilt:0,nextWander:random()*3.5+1,drift:random()*.35+.19,flank:random()<.5?-1:1})
 }
 // Larger, slower foragers live in front of the table corals and behind the closest fans.
 put(2,.124,.572,.064, 1,.38,false,.038,.32)
 put(1,.224,.654,.099, 1,.68,true,.049,-.19)
 put(2,.309,.783,.081, 1,.81,true,.039,.28)
 put(1,.476,.715,.066,-1,.32,false,.052,.24)
 put(1,.655,.771,.112,-1,.91,true,.053,-.28)
 put(2,.828,.586,.072,-1,.66,true,.033,-.32)
 put(2,.529,.866,.069, 1,.8,true,.042,-.27)
 // Different depth, speed and heading within each small cluster of anthias.
 for(let i=0;i<34;i++){
  const f=(i+.32)/34,h=Math.sin(f*4.7)
  const x=.468+.321*f-.024*Math.sin(6*f)+(random()-.5)*(.022+f*.064)
  const y=.442+.051*ease(.24,.03,f)+.158*f+.043*h+(random()-.5)*(.032+f*.094)
  const dist=.12+f*.42+random()*.108
  put(3,x,y,.029+random()*.016,-1,dist,false,.052+.019*random(),-.35+.44*random())
  const c=fish.at(-1)
  c.tilt=-.21+.29*f+.12*(random()-.5)
  c.cruiseTilt=c.tilt
 }
 const all=[shark,...fish]
 let t=0,portrait=false,started=false
 function adjust(vertical){
   if(vertical===portrait&&started)return
   if(!started&&vertical){
    for(let i=0;i<fish.length;i++){
     const c=fish[i],small=c.kind===3
     if(small){c.u=.04+.87*(c.u-.44)/.385;c.v=.678+.57*(c.v-.415)}
     else c.v=.746+.047*(i%4)
    }
   }else if(started)for(const c of fish)c.v=vertical? .694+(c.v-.42)*.41:.45+(c.v-.694)*1.93
   portrait=vertical;started=true
 }
 function scare(c,rx,ry,alarm,small){
   const dir=Math.atan2(ry,rx)+(random()-.5)*(small?1.22:.83)
   const across=Math.cos(dir)
   const deep=(random()<.68?-1:1)*(random()*.67+.25)
   // Give a fish an exit to either side, including into deeper water.
   const d=c.depth<.14?Math.abs(deep):c.depth>.84?-Math.abs(deep):deep
   c.escapeYaw=Math.atan2(d,-across)
   c.escapeTilt=clamp(Math.atan2(Math.sin(dir)*.77,Math.hypot(across,d)),-.78,.78)
   c.delay=.018+random()*.085+(1-alarm)*.055
   c.lockout=1.34+1.85*random()
   c.burst=.51+random()*.36+.21*alarm
   c.power=(small?2.38:1.96)+random()*1.13+alarm*.81
   c.escape=true
 }
 function step(dt,aspect,pointer,W,H){
  t+=dt
  const verticalScale=portrait?.48:Math.min(aspect,2.1)
  for(const c of fish){
    const small=c.kind===3
    const {u,v,heading,tilt,depth,phase}=c
    const rx=u-pointer.x/W,ry=(v-pointer.y/H)/aspect
    const r=portrait?.212:Math.min(.129,.218/aspect)
    const within=r*(pointer.intensity>1.2?1.38:1)*(small?.89:1.06)
    c.lockout-=dt
    if(c.lockout<=0&&pointer.intensity>.1&&rx*rx+ry*ry<within*within){
      scare(c,rx,ry,clamp(1-Math.hypot(rx,ry)/within),small)
    }
    if(c.escape&&(c.delay-=dt)<=0){
     c.alarm=c.burst;c.escape=false
     c.cruiseAngle=c.escapeYaw+(random()-.5)*1.19
     c.cruiseTilt=.22*c.escapeTilt
     c.nextWander=1.88+random()*2.28
    }
    c.alarm=Math.max(0,c.alarm-dt)
    const pulse=c.alarm>0?ease(0,.75,c.alarm/c.burst):0
    if((c.nextWander-=dt)<0){
      c.cruiseAngle=heading+(random()-.5)*(small?1.28:1.54)
      c.cruiseTilt=(random()-.5)*.45
      c.nextWander=2.25+random()*3
    }
    const wiggle=Math.sin(phase+t*c.drift*2.18)
    let course=c.cruiseAngle+.23*wiggle
    let ax=-Math.cos(course),az=Math.sin(course),ay=c.cruiseTilt+.073*Math.cos(phase+1.4*t*c.drift)
    let n=0,ox=0,oy=0,oz=0,alignX=0,alignZ=0,alignY=0,avoidX=0,avoidY=0,avoidZ=0
    for(const b of fish){
      if(c===b)continue
      const dx=b.u-u,dy=(b.v-v)/verticalScale,dz=(b.depth-depth)*.318
      const rr=dx*dx+dy*dy+dz*dz
      if(rr>.057)continue
      // Leave some visual room for bodies that pass on different planes.
      const visual=dx*dx+dy*dy*(small?1.52:1.94)
      const gap=(c.body+b.body)*(portrait?.68:.491)
      if(visual<gap*gap){
        const r=Math.sqrt(visual)+.0001
        const k=(1-r/gap)*(small?.84:1.8)/r
        avoidY-=dy*k;avoidX-=dx*k*.43
      }
      const bubble=(c.body+b.body)*(portrait?.68:.458)
      if(rr<bubble*bubble){
        const dist=Math.sqrt(rr)+.0001
        const k=(1-dist/bubble)*1.32/dist
        avoidX-=k*dx;avoidY-=k*dy;avoidZ-=k*dz
      }
      if(!small||b.kind!==3||rr>.0196||b.alarm>.1)continue
      const k=1-rr/.0196
      n+=k;ox+=k*dx;oy+=k*dy;oz+=k*dz
      alignX-=k*Math.cos(b.heading);alignZ+=k*Math.sin(b.heading);alignY+=k*b.tilt
    }
    if(n>.15){
     // Local alignment and cohesion, weighted out while fleeing. Loose groups
     // split and form again with the new neighbors they actually encounter.
     const f=ease(.15,1.8,n)/n
     ax+=(.86*alignX+5.5*ox)*f
     az+=(.84*alignZ+4.1*oz)*f
     ay+=(.48*alignY+3.8*oy)*f
    }
    if(pulse>0){
     ax=blend(ax,-Math.cos(c.escapeYaw),pulse)
     az=blend(az,Math.sin(c.escapeYaw),pulse)
     ay=blend(ay,c.escapeTilt,pulse)
    }
    const edgeL=portrait?.09:.093,edgeR=portrait?.91:.87
    const top=portrait?.69:.41+.181*(1-ease(.48,.62,u-.041*Math.max(0,Math.cos(heading))))+.128*ease(.65,.806,u)
    const bottom=portrait?.916:.873-.228*ease(.55,.86,u)-.144*(1-ease(.125,.36,u))
    const edgeX=2.88*(ease(edgeL+.078,edgeL-.032,u)-ease(edgeR-.069,edgeR+.036,u))
    const nearEdge=depth>.73||depth<.255
    const edgeZ=2.2*(ease(.25,.056,depth)-ease(.72,.958,depth))
    const edgeY=.97*(ease(top+.043,top-.044,v)-ease(bottom-.053,bottom+.021,v))
    ax+=avoidX*.85+edgeX
    ay+=avoidY*.42+edgeY
    az+=avoidZ*.84+edgeZ
    if(Math.abs(edgeX)>.36&&Math.abs(az)<.62)az+=.6*c.flank
    if(nearEdge&&Math.abs(ax)<.45)ax+=c.flank*.72
    const wish=Math.atan2(az,-ax)
    let diff=wrap(wish-heading)
    if(Math.abs(edgeX)>.82||Math.abs(edgeZ)>.7){
     // Follow through a turn at a boundary instead of backing up.
     c.cruiseAngle+=wrap(wish-c.cruiseAngle)*(1-Math.exp(-dt*3.62))
     if(Math.abs(edgeX)>1.1)c.nextWander=2.44
    }
    if(Math.abs(edgeY)>.4)c.cruiseTilt=blend(c.cruiseTilt,edgeY*.18,dt*2)
    const urgency=Math.max(pulse,.46*clamp(Math.abs(edgeX)),.36*clamp(Math.abs(edgeZ)))
    const maxTurn=(small?2.17:1.5)+urgency*(small?10.4:8)
    if(Math.abs(diff)>2.46&&Math.abs(c.turnRate)>.44)diff=Math.sign(c.turnRate)*Math.abs(diff)
    const omega=clamp(diff*(3.15+urgency*9.5),-maxTurn,maxTurn)
    c.turnRate+=(omega-c.turnRate)*(1-Math.exp(-dt*(7+urgency*16)))
    c.heading=wrap(heading+c.turnRate*dt)
    const tiltTarget=clamp(ay,-.54-pulse*.31,.54+pulse*.31)
    c.tilt+=(tiltTarget-tilt)*(1-Math.exp(-dt*(3.59+pulse*11)))
    c.bank+=(-.082+clamp(c.turnRate*.178,-.54,.54)+.067*wiggle-c.bank)*(1-Math.exp(-dt*7))
    const swim=c.pace*(1+.19*Math.sin(t*.92+phase)+.09*wiggle)
    const targetSpeed=swim*(1+pulse*(c.power||0))*(1-.56*ease(.74,2.49,Math.abs(diff)))
    c.speed+=(targetSpeed-c.speed)*(1-Math.exp(-dt*(targetSpeed>c.speed?8.5:2.24)))
    c.swimTime+=dt*(.60+.48*c.speed/c.pace+Math.min(.78,Math.abs(c.turnRate)*.17)+.67*pulse)
    const s=c.speed*dt*(portrait?1.32:1)
    c.nu=u-Math.cos(c.heading)*Math.cos(c.tilt)*s
    c.nv=v+Math.sin(c.tilt)*s*verticalScale
    c.nd=depth+Math.sin(c.heading)*s*2.11
  }
  for(const c of fish){
   c.u=c.nu;c.v=c.nv;c.depth=c.nd
  }
 }
 function tick(dt,W,H,pointer,zoom=1){
   adjust(W/H<=1.1)
   const pieces=Math.ceil(dt*60-1e-6)
   for(let i=0;i<pieces;i++)step(dt/pieces,W/H,pointer,W,H)
   const a=passage(t)
   const zScale=1+(zoom-1)*.98/a.d
   Object.assign(shark,{swimTime:a.swimTime,yaw:a.yaw,pitch:a.pitch,roll:a.roll,loop:a.t,
    x:W*(.5+(a.x-.5)*(portrait?.54:1)*zScale),
    y:H*(.5+((portrait?.221+(a.y-.25)*.55:a.y)-.5)*zScale),
    length:Math.min(W*(portrait?.86:.511),H*.938)*zScale/a.d,
    depth:1/a.d,z:-1270-a.d*164,haze:a.haze,front:false,inView:true})
   for(const c of fish){
     const f=clamp(c.depth)
     const push=1+(zoom-1)*(.55+f*.77)
     c.x=W*(.5+(c.u-.5)*push)
     c.y=H*(.5+(c.v-.5)*push)
     c.length=Math.min(W,H*1.88)*c.body*(portrait?1.55:1)*(.59+.563*f)*push
     c.z=-600+f*870+(c.front?1010:0)
     c.inView=c.x>-c.length*.6&&c.x<W+c.length*.6&&c.y>-c.length*.5&&c.y<H+c.length*.5
     c.pitch=c.tilt;c.yaw=c.heading;c.roll=c.bank
     c.haze=(c.front?.085:.211)*(1-f)+.013
   }
   return all
 }
 return {all,fish,shark,tick}
}
