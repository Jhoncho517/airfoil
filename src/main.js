import './style.css';
import { SceneView } from './scene.js';
import { AIRCRAFT,demoFlight,demoWeather } from './demo.js';
import { airData,isa,FT,distanceKm } from './physics.js';
import bundledTerrain from './data/demo-terrain.json';
const $=id=>document.getElementById(id),fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const MULTI={B737:'B738',B738:'B738',B739:'B738',A319:'A320',A320:'A320',A321:'A320',B788:'B789',B789:'B789',B78X:'B789'};
const VIEWS={
  earth:['Earth navigation','Explore the geographic position and flight track.','Natural Earth 1:110m geographic boundaries · marker altitude exaggerated. Demo route is a great-circle illustration.'],
  flow:['Aerodynamic view','Rotate the aircraft to explore animated relative airflow.','Kinematic streamline visualization, not a CFD solution. Crosswind deflection is illustrative.'],
  pressure:['Pressure view','Qualitative surface pressure pattern on the approximate airframe.','Blue and teal indicate illustrative lower pressure; amber indicates higher. Not measured pressure or a computed Cp field.'],
  atmosphere:['Atmospheric view','Explore wind direction and speed through vertical pressure levels.','Forecast pressure-level arrows point where wind is blowing; lengths are scaled for visibility.'],
  terrain:['Terrain','Inspect actual elevation samples beneath the aircraft position.','Copernicus DEM GLO-90 via Open-Meteo · 9 × 9 samples across 100 km · 8× vertical exaggeration.'],
  profile:['Flight profile','Inspect the altitude history or replay the complete demo flight.','Demo profile is simulated; tracked history contains only observations collected during this session.'],
  aircraft:['Aircraft explorer','Explore wings, engines, fuselage and tail in true 3D.','Parametric educational model, not manufacturer CAD. Dimensions are representative of the selected reference type.']
};
let state={mode:'earth',progress:.64,model:'B738',flight:demoFlight(),air:null,weather:demoWeather(10668),levels:[],terrain:bundledTerrain,history:[],liveQuery:null,playing:false,weatherKey:null,fetchSeq:0,terrainSeq:0};
let scene;try{scene=new SceneView($('scene'))}catch(e){$('webgl-error').hidden=false;console.warn('WebGL unavailable',e)}
function demoLevels(){return [1000,850,700,500,400,300,250,200,150].map((pressureHpa,i)=>({pressureHpa,heightM:[110,1500,3000,5600,7200,9200,10400,11800,13600][i],tempC:isa([110,1500,3000,5600,7200,9200,10400,11800,13600][i]).tempC,windMps:10+i*3,windDir:235+i*5}));}
state.levels=demoLevels();
const isDemo=()=>state.flight.source==='demo';
function notice(message='',error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);}
function badge(el,text,kind){el.textContent=text;el.className='badge '+kind;}
function set(id,val){$(id).textContent=val;}
function setBusy(id,busy){$(id).disabled=busy;}
function sourceText(){
  if(isDemo()&&state.weather.source==='demo')return 'Illustrative wind and ISA atmosphere; use Fetch weather for actual forecast at the simulated position.';
  if(state.weather.source==='Open-Meteo forecast')return 'Open-Meteo upper-air model · valid '+new Date(state.weather.validAt).toLocaleString()+' · interpolated by geopotential height. Not onboard measurements.';
  return 'ISA standard atmosphere. No verified wind available; airspeed, Mach and dynamic pressure remain unavailable.';
}
function altText(n){return fmt(n*FT)+' ft'}
function render(reset=false,draw=true){
  const f=state.flight;state.air=airData(f,state.weather);
  const a=state.air;
  set('flight-title',f.callsign||'Unknown callsign');set('route-label',isDemo()?f.origin.code+'  →  '+f.destination.code+'  ·  '+f.aircraft:(f.aircraft||'Unknown aircraft type')+(f.registration?' · '+f.registration:'')+(f.icao24?' · '+f.icao24.toUpperCase():''));
  const age=f.observedAt?Math.max(0,(Date.now()-Date.parse(f.observedAt))/1000):null;
  badge($('flight-badge'),isDemo()?'DEMO FLIGHT':age!==null&&age<=120?'TRACKED':'STALE / UNKNOWN',isDemo()?'demo':age!==null&&age<=120?'live':'stale');
  $('refresh').hidden=isDemo()||!state.liveQuery;
  set('phase',f.phase?.toUpperCase()||'UNKNOWN');
  set('altitude',fmt(f.altM*FT));set('alt-kind',isDemo()?'Simulated altitude':(f.altitudeKind||'Reported')+' altitude');
  set('gs',fmt(Number.isFinite(f.groundMps)?f.groundMps*3.6:null));set('track',Number.isFinite(f.track)?'Track '+fmt(f.track)+'° true':'Track unavailable');
  set('vs',fmt(Number.isFinite(f.verticalMps)?f.verticalMps*FT*60:null));
  set('coords',fmt(f.lat,3)+'°, '+fmt(f.lon,3)+'°');
  set('obs-time',isDemo()?'Simulated coordinates':f.observedAt?'Observed '+new Date(f.observedAt).toLocaleTimeString()+' · '+fmt(age)+'s ago':'No position timestamp');
  const w=state.weather;badge($('weather-badge'),w.source==='demo'?'DEMO':w.source==='Open-Meteo forecast'?'FORECAST':'ISA EST.',w.source==='Open-Meteo forecast'?'live':'demo');
  set('temp',fmt(a.tempC,1));set('pressure',fmt(a.pressureHpa,1));set('wind',fmt(Number.isFinite(a.windMps)?a.windMps*3.6:null));set('wind-direction',Number.isFinite(a.windDir)?fmt(a.windDir)+'° true':'Not available');
  set('mach',fmt(a.mach,2));set('density',fmt(a.density,3)+' kg/m³');set('dynamic',a.dynamicPa==null?'—':fmt(a.dynamicPa/1000,1)+' kPa');set('weather-source',sourceText());
  $('timeline').hidden=false;$('progress').hidden=!isDemo();$('timeline').querySelector('.ticks').hidden=!isDemo();
  $('progress').value=Math.round(state.progress*1000);set('progress-label',isDemo()?Math.round(state.progress*100)+'%':state.history.length+' obs.');
  set('timeline-desc',isDemo()?'Simulated route replay':state.playing?'Tracking refresh every 120 seconds':'Session observations · start live refresh');
  set('play',state.playing?'Ⅱ':'▶');$('play').setAttribute('aria-label',state.playing?'Pause':isDemo()?'Play simulated flight':'Start automatic refresh');
  set('view-title',VIEWS[state.mode][0]);set('view-desc',VIEWS[state.mode][1]);set('visual-footer',VIEWS[state.mode][2]);
  $('scene').hidden=state.mode==='profile';$('profile-panel').hidden=state.mode!=='profile';
  $('reset-view').hidden=state.mode==='profile';$('view-tools').hidden=state.mode==='profile';
  $('view-overlay').hidden=state.mode==='profile';set('view-overlay',state.mode==='terrain'?(state.terrain?altText(f.altM)+' MSL · terrain grid '+fmt(state.terrain.lat,2)+'°, '+fmt(state.terrain.lon,2)+'°':'No elevation grid loaded'):state.mode==='atmosphere'?(w.source==='demo'?'ILLUSTRATIVE WIND PROFILE':state.levels.length?'FORECAST LEVELS':'NO FORECAST LEVELS'):state.mode==='earth'?(isDemo()?'DEMO ROUTE':'OBSERVED TRACK')+' · '+altText(f.altM):AIRCRAFT[state.model].name.toUpperCase()+' · '+(state.mode==='aircraft'?'REFERENCE GEOMETRY':'ILLUSTRATIVE MODEL'));
  $('webgl-error').hidden=!!scene||state.mode==='profile';
  if(scene){scene.active=state.mode!=='profile';if(state.mode!=='profile'&&draw)scene.view(state.mode,state,reset);}
  if(state.mode==='profile')requestAnimationFrame(drawProfile);
  renderDetails();
  $('airframe').value=state.model;set('model-note',isDemo()?'Approximate geometry':f.type?'Reference type: '+f.type:'Unknown type · generic reference');
}
function renderDetails(){
  const f=state.flight,a=AIRCRAFT[state.model],w=state.weather,t=state.terrain;
  const card=(label,value)=>'<div>'+esc(label)+'<strong>'+esc(value)+'</strong></div>';
  const grid=list=>'<div class="detail-grid">'+list.map(x=>card(...x)).join('')+'</div>';
  let html='';
  if(state.mode==='earth'){
    html='<h2>Position and track</h2>'+grid([['Latitude',fmt(f.lat,4)+'°'],['Longitude',fmt(f.lon,4)+'°'],['Altitude',altText(f.altM)]])+'<p>Geographic boundaries: Natural Earth. '+(isDemo()?'Route path is a simulated great-circle segment.':'The amber trail shows observed positions during this session. Origin, destination and future route are not inferred.')+'</p>';
  }else if(state.mode==='flow'){
    html='<h2>Airflow model</h2><p>Streamlines are a qualitative, procedural animation with an approximate wind-relative direction, not calculated local fluid trajectories. Actual wing-scale flow requires aircraft-specific geometry and boundary conditions.</p>'+grid([['Estimated true airspeed',state.air.trueMps==null?'Unavailable':fmt(state.air.trueMps*3.6)+' km/h'],['Dynamic pressure',state.air.dynamicPa==null?'Unavailable':fmt(state.air.dynamicPa/1000,1)+' kPa'],['Angle of attack','Not available']]);
  }else if(state.mode==='pressure'){
    html='<h2>Relative pressure illustration</h2><div class="legend"></div><div class="legend-labels"><span>Illustrative lower</span><span>Illustrative higher</span></div><p>Surface colors are qualitative, not numerical pressure values. Ambient pressure in the telemetry panel is separately calculated from ISA or interpolated forecast pressure levels.</p>';
  }else if(state.mode==='terrain'){
    html='<h2>Geographic terrain</h2><p>'+ (t?'Sampled from '+esc(t.source)+'. The grid contains 81 elevation points, approximately 12.5 km apart. Vertical relief is exaggerated 8×.':'No terrain data for this position. Request a new elevation grid.')+'</p>'+
      (t?grid([['Min elevation',fmt(Math.min(...t.elevations))+' m'],['Max elevation',fmt(Math.max(...t.elevations))+' m'],['Grid center',fmt(t.lat,2)+'°, '+fmt(t.lon,2)+'°']]):'')+
      '<button id="terrain-refresh" class="secondary">Fetch terrain here</button><p>Contains modified Copernicus DEM GLO-90 data (2021) via <a href="https://open-meteo.com/en/docs/elevation-api" target="_blank" rel="noopener">Open-Meteo</a>; <a href="https://doi.org/10.5270/ESA-c5d3d65" target="_blank" rel="noopener">source DOI</a>. Not for terrain clearance.</p>';
  }else if(state.mode==='atmosphere'){
    html='<h2>Vertical atmospheric profile</h2><p>'+esc(sourceText())+'</p>';
    if(state.levels.length)html+='<table class="wind-table"><thead><tr><th>Pressure</th><th>Height (ft)</th><th>Wind (km/h)</th><th>From (°)</th><th>Temp. (°C)</th></tr></thead><tbody>'+state.levels.map(l=>'<tr><td>'+fmt(l.pressureHpa)+' hPa</td><td>'+fmt(l.heightM*FT)+'</td><td>'+fmt(l.windMps*3.6)+'</td><td>'+fmt(l.windDir)+'</td><td>'+fmt(l.tempC,1)+'</td></tr>').join('')+'</tbody></table>';
  }else if(state.mode==='profile'){
    html='<h2>Flight progression</h2><p>'+ (isDemo()?'This training scenario demonstrates a climb, cruise and descent. No actual aircraft or flight is represented.':'Live altitude samples are recorded from the provider during this session. Start automatic refresh or use Refresh live to add observations.')+'</p>';
  }else{
    html='<h2>'+esc(a.name)+'</h2><p>Choose an approximate reference airframe. The wing uses a symmetric NACA-style thickness profile, not proprietary manufacturer geometry.</p><label for="detail-airframe">Reference model </label><select id="detail-airframe" class="secondary">'+Object.entries(AIRCRAFT).map(([k,m])=>'<option value="'+k+'" '+(k===state.model?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select>'+grid([['Length',a.length+' m'],['Wingspan',a.span+' m'],['Wing area',a.area+' m²'],['Fuselage diameter',a.diameter+' m'],['Approx. sweep',a.sweep+'°'],['Engines',a.engines]]);
  }
  $('details').innerHTML=html;
  $('terrain-refresh')?.addEventListener('click',()=>fetchTerrain(true));
  $('detail-airframe')?.addEventListener('change',e=>selectModel(e.target.value));
}
function drawProfile(){
  const c=$('profile-chart'),rect=c.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const dpr=Math.min(devicePixelRatio,2);c.width=rect.width*dpr;c.height=rect.height*dpr;
  const g=c.getContext('2d');g.scale(dpr,dpr);const W=rect.width,H=rect.height,left=43,right=12,top=12,bottom=30;
  const points=isDemo()?Array.from({length:101},(_,i)=>({x:i/100,alt:demoFlight(i/100,state.model).altM*FT})):state.history.map((p,i)=>({x:state.history.length===1?.5:i/(state.history.length-1),alt:p.altM*FT}));
  const max=Math.max(40000,...points.map(p=>p.alt));const X=x=>left+x*(W-left-right),Y=y=>H-bottom-y/max*(H-top-bottom);
  g.font='10px system-ui';g.strokeStyle='#244356';g.fillStyle='#9bb6c7';g.textAlign='right';
  for(let i=0;i<=4;i++){let y=max*i/4;g.beginPath();g.moveTo(left,Y(y));g.lineTo(W-right,Y(y));g.stroke();g.fillText(fmt(y/1000,1)+'k',left-6,Y(y)+3);}
  if(points.length){g.beginPath();points.forEach((p,i)=>i?g.lineTo(X(p.x),Y(p.alt)):g.moveTo(X(p.x),Y(p.alt)));g.lineTo(X(points.at(-1).x),Y(0));g.lineTo(X(points[0].x),Y(0));g.closePath();g.fillStyle='#37b7cf28';g.fill();
    g.beginPath();points.forEach((p,i)=>i?g.lineTo(X(p.x),Y(p.alt)):g.moveTo(X(p.x),Y(p.alt)));g.strokeStyle='#79e6e9';g.lineWidth=2;g.stroke();
    const p=isDemo()?{x:state.progress,alt:state.flight.altM*FT}:points.at(-1);g.beginPath();g.arc(X(p.x),Y(p.alt),5,0,Math.PI*2);g.fillStyle='#aafaff';g.fill();}
  g.fillStyle='#9bb6c7';g.textAlign='left';g.fillText(isDemo()?'Departure':'First observation',left,H-6);g.textAlign='right';g.fillText(isDemo()?'Arrival':'Latest observation',W-right,H-6);
  set('profile-caption',isDemo()?'Altitude in thousands of feet · simulated flight progress':'Altitude in thousands of feet · observations in collection order');
}
async function api(path,params){const res=await fetch('/api/'+path+'?'+new URLSearchParams(params),{signal:AbortSignal.timeout(30000)});const data=await res.json();if(!res.ok)throw Error(data.error||'Request failed');return data}
function clearWeather(){state.weather=isDemo()?demoWeather(state.flight.altM):{...isa(state.flight.altM),source:'ISA standard atmosphere'};state.levels=isDemo()?demoLevels():[];state.weatherKey=null}
function currentKey(){const f=state.flight;return f.lat.toFixed(3)+','+f.lon.toFixed(3)+','+f.altM.toFixed(0)}
async function fetchWeather(){
  const f={...state.flight},seq=++state.fetchSeq,key=currentKey();setBusy('weather-button',true);notice('Requesting upper-air forecast…');
  try{const data=await api('weather',{lat:f.lat,lon:f.lon,alt:f.altM});if(seq!==state.fetchSeq||key!==currentKey())return;
    state.levels=data.levels;state.weather=data.sample||{...isa(f.altM),source:'ISA standard atmosphere'};state.weatherKey=key;
    notice(data.sample?'Forecast updated for the current position.':'Forecast levels loaded, but altitude is outside the valid range. ISA fallback.',!data.sample);render(false);
  }catch(e){if(seq!==state.fetchSeq)return;notice('Weather not updated: '+e.message,true)}
  finally{if(seq===state.fetchSeq)setBusy('weather-button',false)}
}
async function fetchTerrain(force=false){
  const f={...state.flight};
  if(!force&&state.terrain&&distanceKm(f,state.terrain)<18)return;
  const seq=++state.terrainSeq,key=currentKey();notice('Requesting Copernicus elevation samples…');
  try{const t=await api('terrain',{lat:f.lat,lon:f.lon});if(seq!==state.terrainSeq||key!==currentKey())return;state.terrain=t;notice('Terrain updated from Copernicus DEM.');render(false)}
  catch(e){if(seq===state.terrainSeq)notice('Terrain not updated: '+e.message,true)}
}
function selectModel(type){if(!AIRCRAFT[type])return;state.model=type;if(isDemo())state.flight=demoFlight(state.progress,type);render(true)}
function switchMode(mode){if(!VIEWS[mode])return;state.mode=mode;document.querySelectorAll('#navigation button').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',b.dataset.mode===mode?'true':'false')});render(true);if(mode==='terrain')fetchTerrain();}
function scrub(p){
  state.progress=p;state.flight=demoFlight(p,state.model);if(state.terrain&&distanceKm(state.flight,state.terrain)>24)state.terrain=null;
  if(!state.terrain&&distanceKm(state.flight,bundledTerrain)<18)state.terrain=bundledTerrain;
  if(state.weatherKey!==currentKey())clearWeather();render(false,state.mode!=='aircraft'&&state.mode!=='pressure');
}
let lookupSeq=0;
async function lookup(q,refresh=false,sample=false,autoTrack=false){
  q=q.trim();if(!q&&!sample)return;const seq=++lookupSeq;setBusy('search-button',true);setBusy('refresh',true);setBusy('live-sample',true);notice(sample?'Finding a currently airborne commercial flight in the northeastern US…':'Searching live aircraft states…');
  try{
    const f=sample?await api('live-sample',{}):await api('flight',{q});if(seq!==lookupSeq)return;
    if(!refresh||state.flight.icao24!==f.icao24){state.history=[];state.playing=autoTrack;}
    state.flight=f;state.liveQuery=f.icao24||q;if(sample)$('flight-query').value=f.callsign||f.icao24;state.model=MULTI[f.type]||'GENERIC';state.fetchSeq++;state.terrainSeq++;setBusy('weather-button',false);
    if(!state.history.some(p=>p.observedAt===f.observedAt&&p.lat===f.lat&&p.lon===f.lon))state.history.push(f);
    if(state.history.length>240)state.history.shift();if(!state.terrain||distanceKm(f,state.terrain)>24)state.terrain=null;clearWeather();
    notice('Aircraft found. Flight state is from OpenSky; model and registration are referenced when available.');render(!refresh);await fetchWeather();if(state.mode==='terrain')await fetchTerrain();
  }catch(e){if(seq===lookupSeq)notice('Flight not updated: '+e.message,true)}
  finally{if(seq===lookupSeq){setBusy('search-button',false);setBusy('refresh',false);setBusy('live-sample',false)}}
}
function resetDemo(){
  ++lookupSeq;++state.fetchSeq;++state.terrainSeq;setBusy('search-button',false);setBusy('weather-button',false);setBusy('refresh',false);setBusy('live-sample',false);
  state.progress=.64;state.model='B738';state.flight=demoFlight();state.terrain=bundledTerrain;state.history=[];state.liveQuery=null;state.playing=false;clearWeather();notice('Demo flight · no tracking connection required.');render(true);
}
$('flight-search').addEventListener('submit',e=>{e.preventDefault();lookup($('flight-query').value)});
$('demo-button').addEventListener('click',resetDemo);$('live-sample').addEventListener('click',()=>lookup('',false,true,true));$('refresh').addEventListener('click',()=>lookup(state.liveQuery,true));$('weather-button').addEventListener('click',fetchWeather);
$('navigation').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b)switchMode(b.dataset.mode)});
$('airframe').addEventListener('change',e=>selectModel(e.target.value));$('reset-view').addEventListener('click',()=>scene?.reset(state));
$('progress').addEventListener('input',e=>{state.playing=false;scrub(Number(e.target.value)/1000)});
$('play').addEventListener('click',()=>{state.playing=!state.playing;if(state.playing&&isDemo()&&state.progress>=1)scrub(0);render(false,false);if(state.playing&&!isDemo())lookup(state.liveQuery,true)});
setInterval(()=>{if(state.playing&&isDemo()){const p=Math.min(1,state.progress+.003);if(p===1)state.playing=false;scrub(p)}},500);
setInterval(()=>{if(state.playing&&!isDemo()&&!$('refresh').disabled)lookup(state.liveQuery,true)},120000);
setInterval(()=>{if(!isDemo())render(false,false)},15000);
function connectivity(){set('connection',navigator.onLine?'Online':'Offline');$('status-dot').style.background=navigator.onLine?'#73d3ab':'#f2a75a';}
window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);window.addEventListener('resize',()=>{if(state.mode==='profile')drawProfile()});connectivity();
notice('Demo route · real geographic boundaries and bundled Copernicus elevation samples.');render(true);
const launch=new URLSearchParams(location.search);
if(launch.get('live')==='1')lookup('',false,true,true);
else if(launch.get('flight')){$('flight-query').value=launch.get('flight').slice(0,12);lookup($('flight-query').value,false,false,true);}
