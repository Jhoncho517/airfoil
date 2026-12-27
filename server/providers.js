import {interpolateAtmosphere,clamp,wrapLon} from '../src/physics.js';
const cache=new Map();let oauth;
const timeout=15000;
function memo(key,ttl,fn){
  const old=cache.get(key);if(old&&Date.now()-old.at<ttl)return old.data;
  const data=Promise.resolve().then(fn).catch(e=>{if(cache.get(key)?.data===data)cache.delete(key);throw e});
  cache.set(key,{at:Date.now(),data});
  if(cache.size>180)cache.delete(cache.keys().next().value);
  return data;
}
export async function json(url,opts={}){
  const r=await fetch(url,{...opts,signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Object.assign(new Error('Upstream returned HTTP '+r.status),{status:r.status===429?429:502});
  return r.json();
}
async function skyHeaders(){
  const id=process.env.OPENSKY_CLIENT_ID,secret=process.env.OPENSKY_CLIENT_SECRET;
  if(!id||!secret)return {};
  if(!oauth||oauth.exp<Date.now()){
    const j=await json('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:id,client_secret:secret})});
    oauth={token:j.access_token,exp:Date.now()+Math.max(0,j.expires_in-30)*1000};
  }
  return {Authorization:'Bearer '+oauth.token};
}
export const IATA={AA:'AAL',DL:'DAL',UA:'UAL',BA:'BAW',AF:'AFR',LH:'DLH',EK:'UAE',QR:'QTR',ET:'ETH',TK:'THY',WN:'SWA',B6:'JBU',AC:'ACA',KL:'KLM',LX:'SWR',SQ:'SIA',QF:'QFA',AS:'ASA',VS:'VIR',KQ:'KQA',TC:'ATC',NH:'ANA',JL:'JAL'};
export const normalize=q=>q.trim().toUpperCase().replace(/\s/g,'');
export function callsign(q){const m=normalize(q).match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);return m&&IATA[m[1]]?IATA[m[1]]+m[2]:normalize(q);}
export function parseState(s,now=Date.now()){
  if(!Array.isArray(s)||!Number.isFinite(s[5])||!Number.isFinite(s[6]))return null;
  const alt=Number.isFinite(s[13])?s[13]:s[7];
  if(!Number.isFinite(alt))return null;
  return {icao24:s[0],callsign:s[1]?.trim()||s[0],lon:s[5],lat:s[6],altM:alt,
    altitudeKind:Number.isFinite(s[13])?'Geometric':'Barometric',groundMps:s[9],track:s[10],verticalMps:s[11],
    onGround:s[8],source:'OpenSky',observedAt:Number.isFinite(s[3])?new Date(s[3]*1000).toISOString():null,
    ageSec:Number.isFinite(s[3])?Math.max(0,Math.round(now/1000-s[3])):null,phase:s[8]?'Ground':s[11]>2?'Climb':s[11]<-2?'Descent':'Cruise'};
}
async function metadata(id){
  try{return (await memo('meta:'+id,86400000,()=>json('https://api.adsbdb.com/v0/aircraft/'+encodeURIComponent(id)))).response.aircraft}catch{return null}
}
export async function flight(q){
  q=normalize(q);
  if(!/^[A-Z0-9-]{2,12}$/.test(q))throw Object.assign(new Error('Enter a flight callsign, IATA flight number, registration or six-character ICAO hex.'),{status:400});
  let hex=/^[0-9A-F]{6}$/.test(q)?q.toLowerCase():null, meta=null;
  const cs=callsign(q);
  // Registration resolution for formats like N123AB, G-ABCD, or 5H-ABC.
  if(!hex&&(/-/.test(q)||/^N\d/.test(q))){meta=await metadata(q);if(meta?.mode_s)hex=meta.mode_s.toLowerCase();}
  const params=new URLSearchParams();
  if(hex)params.set('icao24',hex);
  else if(process.env.OPENSKY_BBOX){
    const [a,b,c,d]=process.env.OPENSKY_BBOX.split(',').map(Number);
    if([a,b,c,d].every(Number.isFinite)){params.set('lamin',a);params.set('lomin',b);params.set('lamax',c);params.set('lomax',d);}
  }
  const data=await memo('sky:'+params,45000,async()=>json('https://opensky-network.org/api/states/all?'+params,{headers:await skyHeaders()}));
  let matches=(data.states||[]).filter(s=>hex?s[0]===hex:s[1]?.trim().toUpperCase()===cs).map(s=>parseState(s)).filter(Boolean);
  if(!matches.length&&!hex&&cs===q){meta=await metadata(q);if(meta?.mode_s)matches=(data.states||[]).filter(s=>s[0]===meta.mode_s.toLowerCase()).map(s=>parseState(s)).filter(Boolean);}
  if(!matches.length)throw Object.assign(new Error('No active matching aircraft with position and altitude. Try its operating callsign or ICAO hex; coverage and rate limits vary.'),{status:404});
  if(matches.length>1)throw Object.assign(new Error('Multiple aircraft match. Search by ICAO hex instead.'),{status:409});
  const f=matches[0];meta=meta||await metadata(f.icao24);
  return {...f,type:meta?.icao_type||null,aircraft:meta?.type||null,registration:meta?.registration||null,metadataSource:meta?'adsbdb':null};
}
// Pick a recent commercial flight, never a synthetic or private-aircraft example.
export function selectLiveAircraft(states,now=Date.now()){
  const prefixes=new Set(Object.values(IATA));
  return (states||[]).map(s=>parseState(s,now)).filter(f=>f&&!f.onGround&&f.altM>3000&&Number.isFinite(f.groundMps)&&f.groundMps>95&&f.ageSec!==null&&f.ageSec<=90&&prefixes.has(f.callsign.slice(0,3))&&/^\w{3}\d/.test(f.callsign)).sort((a,b)=>a.ageSec-b.ageSec||b.altM-a.altM)[0]||null;
}
export async function liveSample(){
  // Fixed northeastern US region, not the passenger's location. A bounding box
  // uses fewer API credits than the global state feed.
  const params=new URLSearchParams({lamin:'39',lamax:'44',lomin:'-83',lomax:'-70'});
  const data=await memo('sky:'+params,45000,async()=>json('https://opensky-network.org/api/states/all?'+params,{headers:await skyHeaders()}));
  const f=selectLiveAircraft(data.states);
  if(!f)throw Object.assign(new Error('No fresh airborne commercial aircraft returned for this region. Try again later or enter a known flight identifier.'),{status:404});
  const meta=await metadata(f.icao24);
  return {...f,type:meta?.icao_type||null,aircraft:meta?.type||null,registration:meta?.registration||null,metadataSource:meta?'adsbdb':null};
}
const LEVELS=[1000,925,850,700,600,500,400,350,300,250,200,150,100];
export function forecastFromResponse(data,altM,at=Date.now()){
  const h=data.hourly, times=h?.time||[];
  if(!times.length)throw new Error('Missing hourly forecast');
  const i=times.reduce((best,t,j)=>Math.abs(Date.parse(t+'Z')-at)<Math.abs(Date.parse(times[best]+'Z')-at)?j:best,0);
  const rows=LEVELS.map(p=>({pressureHpa:p,heightM:h['geopotential_height_'+p+'hPa']?.[i],tempC:h['temperature_'+p+'hPa']?.[i],
    windMps:h['wind_speed_'+p+'hPa']?.[i],windDir:h['wind_direction_'+p+'hPa']?.[i]}));
  const levels=rows.filter(l=>[l.heightM,l.tempC,l.windMps,l.windDir].every(Number.isFinite)&&l.heightM>=(data.elevation??-500)-100);
  const sample=interpolateAtmosphere(levels,altM);
  return {sample:sample?{...sample,source:'Open-Meteo forecast',validAt:times[i]+'Z'}:null,levels,validAt:times[i]+'Z',fetchedAt:new Date().toISOString(),source:'Open-Meteo forecast',gridLat:data.latitude,gridLon:data.longitude};
}
function meteoUrl(path,params){
  const key=process.env.OPEN_METEO_API_KEY;
  if(key)params.set('apikey',key);
  return 'https://'+(key?'customer-':'')+'api.open-meteo.com/v1/'+path+'?'+params;
}
export async function weather(lat,lon,altM,at=Date.now()){
  const hourly=LEVELS.flatMap(p=>['temperature','wind_speed','wind_direction','geopotential_height'].map(v=>v+'_'+p+'hPa')).join(',');
  const params=new URLSearchParams({latitude:lat.toFixed(2),longitude:lon.toFixed(2),hourly,forecast_days:'2',past_days:'1',timezone:'GMT',wind_speed_unit:'ms',cell_selection:'nearest'});
  const data=await memo('weather:'+params,300000,()=>json(meteoUrl('forecast',params)));
  return forecastFromResponse(data,altM,at);
}
export function terrainCoordinates(lat,lon,n=9,spanKm=100){
  const half=spanKm/2, coords=[];
  const dlat=half/111.195,dlon=half/(111.195*Math.max(.1,Math.cos(lat*Math.PI/180)));
  for(let row=0;row<n;row++)for(let col=0;col<n;col++)coords.push({lat:clamp(lat+dlat*(1-2*row/(n-1)),-89.99,89.99),lon:wrapLon(lon+dlon*(2*col/(n-1)-1))});
  return coords;
}
export async function terrain(lat,lon){
  // Center grid on rounded location for reusable cached samples; report actual center.
  lat=Math.round(lat*100)/100;lon=Math.round(lon*100)/100;
  const n=9,spanKm=100,coords=terrainCoordinates(lat,lon,n,spanKm),params=new URLSearchParams({latitude:coords.map(p=>p.lat.toFixed(5)).join(','),longitude:coords.map(p=>p.lon.toFixed(5)).join(',')});
  const data=await memo('terrain:'+params,3600000,()=>json(meteoUrl('elevation',params)));
  if(!Array.isArray(data.elevation)||data.elevation.length!==n*n||!data.elevation.every(Number.isFinite))throw new Error('Incomplete terrain elevation response');
  return {lat,lon,n,spanKm,elevations:data.elevation,source:'Copernicus DEM GLO-90 via Open-Meteo',fetchedAt:new Date().toISOString()};
}
