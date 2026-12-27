import {greatCircle,bearing,clamp,lerp,isa} from './physics.js';
export const AIRCRAFT={
  B738:{name:'Boeing 737-800',length:39.5,span:35.8,area:124.6,diameter:3.76,engines:'2 × CFM56-7B',sweep:25},
  A320:{name:'Airbus A320',length:37.57,span:35.8,area:122.6,diameter:3.95,engines:'2 × CFM56 / V2500',sweep:25},
  B789:{name:'Boeing 787-9',length:62.81,span:60.12,area:377,diameter:5.77,engines:'2 × GEnx / Trent 1000',sweep:32},
  GENERIC:{name:'Generic twin-engine jet',length:42,span:38,area:140,diameter:4,engines:'2 × illustrative turbofans',sweep:27}
};
export const ROUTE={origin:{code:'JFK',city:'New York',lat:40.6413,lon:-73.7781},destination:{code:'SFO',city:'San Francisco',lat:37.6213,lon:-122.379}};
export function demoFlight(progress=.64,model='B738'){
  const t=clamp(progress,0,1), pos=greatCircle(ROUTE.origin,ROUTE.destination,t);
  const altM=t<.18?lerp(0,10668,t/.18):t>.83?lerp(10668,0,(t-.83)/.17):10668;
  const groundMps=t<.18?lerp(65,238,t/.18):t>.83?lerp(238,67,(t-.83)/.17):238;
  return {...pos,altM,groundMps,track:bearing(pos,ROUTE.destination),verticalMps:t<.18?9:t>.83?-8:0,
    callsign:'AV DEMO',type:model,aircraft:AIRCRAFT[model].name,registration:null,source:'demo',observedAt:null,
    origin:ROUTE.origin,destination:ROUTE.destination,progress:t,phase:t<.18?'Climb':t>.83?'Descent':'Cruise'};
}
export function demoWeather(altM){
  return {...isa(altM),windMps:27,windDir:265,source:'demo',validAt:null};
}
