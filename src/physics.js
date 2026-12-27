export const R=287.05, G=9.80665, GAMMA=1.4, FT=3.280839895, DEG=Math.PI/180;
export const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const wrapLon=l=>((l+180)%360+360)%360-180;
export function isa(altM){
  const h=clamp(altM,-500,20000), base=Math.min(h,11000);
  const T=288.15-.0065*base;
  const p=101325*(T/288.15)**(G/(R*.0065))*Math.exp(-G*Math.max(0,h-11000)/(R*T));
  return {tempC:T-273.15,pressureHpa:p/100,density:p/(R*T)};
}
// Meteorological direction is the direction FROM which the wind blows.
export function windVector(speed,direction){return {east:-speed*Math.sin(direction*DEG),north:-speed*Math.cos(direction*DEG)};}
export function groundVector(speed,track){return {east:speed*Math.sin(track*DEG),north:speed*Math.cos(track*DEG)};}
export function airData(flight,weather){
  const at=weather||isa(flight.altM), t=at.tempC+273.15;
  const density=at.pressureHpa*100/(R*t);
  const haveGround=Number.isFinite(flight.groundMps)&&Number.isFinite(flight.track);
  const haveWind=Number.isFinite(at.windMps)&&Number.isFinite(at.windDir);
  const v=haveGround?groundVector(flight.groundMps,flight.track):null;
  const w=haveWind?windVector(at.windMps,at.windDir):null;
  const speed=v&&w?Math.hypot(v.east-w.east,v.north-w.north):null;
  const q=speed===null?null:.5*density*speed**2;
  return {...at,density,trueMps:speed,mach:speed===null?null:speed/Math.sqrt(GAMMA*R*t),dynamicPa:q,
    relativeAngle:v&&w?wrapLon(Math.atan2(v.east-w.east,v.north-w.north)/DEG-flight.track):0,
    windSource:haveWind?at.source:null};
}
export function distanceKm(a,b){
  const dlat=(b.lat-a.lat)*DEG,dlon=wrapLon(b.lon-a.lon)*DEG;
  const h=Math.sin(dlat/2)**2+Math.cos(a.lat*DEG)*Math.cos(b.lat*DEG)*Math.sin(dlon/2)**2;
  return 6371*2*Math.asin(Math.sqrt(clamp(h,0,1)));
}
export function bearing(a,b){
  const dl=wrapLon(b.lon-a.lon)*DEG, p=a.lat*DEG,q=b.lat*DEG;
  return (Math.atan2(Math.sin(dl)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(dl))/DEG+360)%360;
}
const xyz=({lat,lon})=>[Math.cos(lat*DEG)*Math.cos(lon*DEG),Math.sin(lat*DEG),Math.cos(lat*DEG)*Math.sin(lon*DEG)];
export function greatCircle(a,b,t){
  const u=xyz(a),v=xyz(b),omega=Math.acos(clamp(u.reduce((s,x,i)=>s+x*v[i],0),-1,1));
  if(omega<1e-8)return {...a};
  if(Math.PI-omega<1e-8)return {lat:lerp(a.lat,b.lat,t),lon:wrapLon(a.lon+wrapLon(b.lon-a.lon)*t)};
  const x=u.map((p,i)=>(Math.sin((1-t)*omega)*p+Math.sin(t*omega)*v[i])/Math.sin(omega));
  return {lat:Math.atan2(x[1],Math.hypot(x[0],x[2]))/DEG,lon:Math.atan2(x[2],x[0])/DEG};
}
// Interpolate in geopotential height: log-pressure, temperature, and vector wind.
export function interpolateAtmosphere(levels,altM){
  const rows=levels.filter(l=>[l.heightM,l.pressureHpa,l.tempC,l.windMps,l.windDir].every(Number.isFinite)&&l.pressureHpa>0).sort((a,b)=>a.heightM-b.heightM);
  if(rows.length<2||altM<rows[0].heightM||altM>rows.at(-1).heightM)return null;
  let i=rows.findIndex(r=>r.heightM>=altM);i=Math.max(1,i);
  const a=rows[i-1],b=rows[i],t=clamp((altM-a.heightM)/(b.heightM-a.heightM||1),0,1);
  const wa=windVector(a.windMps,a.windDir),wb=windVector(b.windMps,b.windDir);
  const e=lerp(wa.east,wb.east,t),n=lerp(wa.north,wb.north,t);
  return {tempC:lerp(a.tempC,b.tempC,t),pressureHpa:Math.exp(lerp(Math.log(a.pressureHpa),Math.log(b.pressureHpa),t)),
    windMps:Math.hypot(e,n),windDir:(Math.atan2(-e,-n)/DEG+360)%360,bracket:[a.pressureHpa,b.pressureHpa]};
}
