export const POUR_MS=5350, pourStart=.31, pourEnd=.755
export function transfer(u){
 const t=Math.max(0,Math.min(1,(u-pourStart-.032)/(pourEnd-pourStart)))
 return t*t*(3-2*t)
}
